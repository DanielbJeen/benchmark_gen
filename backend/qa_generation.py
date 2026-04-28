"""
Microservice for generating synthetic Q&A datasets using local LLMs (Ollama) 
with multi-document reasoning and specific personas.
"""
import os
import re
import json
import glob
from typing import List, Dict, Optional, Tuple

import ollama
import PyPDF2
import numpy as np
from docx import Document as DocxDocument
from langchain_core.documents import Document
from sentence_transformers import SentenceTransformer
from langchain_text_splitters import RecursiveCharacterTextSplitter

from personas_loader import PersonaLoader
from dal import VectorDAL

# ── Distribution constants ────────────────────────────────────────────────────
MULTI_DOC_RATIO = 0.40
PERSONA_RATIO   = 0.40
# template fills the remainder: 1 - 0.40 - 0.40 = 0.20

# ── Multi-doc reasoning rotation order ───────────────────────────────────────
REASONING_TYPES = ["contradiction", "synthesis", "gap_analysis"]

# ── Max self-correction retries per multi-doc question ───────────────────────
MAX_RETRIES = 3


# ─────────────────────────────────────────────────────────────────────────────
# DocumentProcessor
# ─────────────────────────────────────────────────────────────────────────────

class DocumentProcessor:
    """Handles multi-format document loading, chunking, and embedding."""

    def __init__(self, vector_dal: VectorDAL):
        self.text_splitter = RecursiveCharacterTextSplitter(
            chunk_size=1000,
            chunk_overlap=200,
            separators=["\n\n", "\n", ". ", " ", ""]
        )
        self.embedding_model = SentenceTransformer('all-MiniLM-L6-v2')
        self.vector_dal = vector_dal
        self.ollama_client = ollama.Client()


    def load_documents(self, source_path: str) -> List[Document]:
        """Load .txt, .pdf, .md, .docx files from source_path."""
        documents = []
        for ext in ('*.txt', '*.pdf', '*.md', '*.docx'):
            for file_path in glob.glob(os.path.join(source_path, ext)):
                try:
                    content = self._read_file(file_path)
                    if content.strip():
                        documents.append(Document(
                            page_content=content,
                            metadata={"source": os.path.basename(file_path)}
                        ))
                        print(f"  📄 Loaded: {os.path.basename(file_path)}")
                except Exception as e:
                    print(f"  ⚠️  Skipping {os.path.basename(file_path)}: {e}")
        return documents

    def _read_file(self, file_path: str) -> str:
        ext = os.path.splitext(file_path)[1].lower()
        if ext in ('.txt', '.md'):
            with open(file_path, 'r', encoding='utf-8') as f:
                return f.read()
        elif ext == '.pdf':
            return self._read_pdf(file_path)
        elif ext == '.docx':
            return self._read_docx(file_path)
        raise ValueError(f"Unsupported format: {ext}")

    def _read_pdf(self, file_path: str) -> str:
        with open(file_path, 'rb') as f:
            reader = PyPDF2.PdfReader(f)
            return "\n".join(page.extract_text() or "" for page in reader.pages)

    def _read_docx(self, file_path: str) -> str:
        doc = DocxDocument(file_path)
        return "\n".join(p.text for p in doc.paragraphs)

    def chunk_documents(self, documents: List[Document]) -> List[Document]:
        chunks = []
        for doc in documents:
            chunks.extend(self.text_splitter.split_documents([doc]))
        return chunks

    def create_embeddings(self, chunks: List[Document]) -> np.ndarray:
        print("  🧠 Computing embeddings via Ollama (nomic-embed-text)...")
        texts = [c.page_content for c in chunks]
        embeddings = []
        
        for text in texts:
            response = self.ollama_client.embeddings(
                model='nomic-embed-text', 
                prompt=text
            )
            embeddings.append(response['embedding'])
            
        return np.array(embeddings)
    def find_semantic_pairs(
        self, chunks: List[Document], embeddings: np.ndarray, threshold: float = 0.3
    ) -> List[Tuple[int, int, float]]:
        """
        Find cross-document chunk pairs sorted by semantic similarity (desc).
        Returns: list of (idx1, idx2, cosine_similarity)
        """
        # Act like DAL already exists and use it to store and query vectors
        self.vector_dal.save_embeddings(chunks, embeddings)
        return self.vector_dal.find_semantic_pairs(threshold=threshold)


# ─────────────────────────────────────────────────────────────────────────────
# QAGenerator
# ─────────────────────────────────────────────────────────────────────────────

class QAGenerator:
    """Generates Q&A pairs via Ollama using three distinct strategies."""

    # ── Multi-doc reasoning prompts ───────────────────────────────────────────
    _MULTI_DOC_PROMPTS: Dict[str, str] = {
        "contradiction": (
            "You are an analyst identifying conflicting information across documents.\n\n"
            "Document A ({doc1}):\n{chunk1}\n\n"
            "Document B ({doc2}):\n{chunk2}\n\n"
            "Task: Identify a specific factual point where these two documents CONTRADICT or "
            "conflict with each other (e.g., different dates, different requirements, opposing "
            "instructions for the same situation).\n"
            "Create a question that highlights this contradiction and can only be fully understood "
            "by reading BOTH documents.\n"
            "Provide a clear answer that names both documents and explains the conflict.\n\n"
            "Respond with valid JSON only — no markdown fences:\n"
            '{{"reasoning_type": "contradiction", "question": "...", "answer": "..."}}'
        ),
        "synthesis": (
            "You are an analyst synthesizing complementary information across documents.\n\n"
            "Document A ({doc1}):\n{chunk1}\n\n"
            "Document B ({doc2}):\n{chunk2}\n\n"
            "Task: Identify a concept in Document A and a related condition or detail in Document B "
            "that together produce a complete, richer answer than either document provides alone.\n"
            "Create a question that can ONLY be fully answered by combining facts from BOTH sources.\n\n"
            "Respond with valid JSON only — no markdown fences:\n"
            '{{"reasoning_type": "synthesis", "question": "...", "answer": "..."}}'
        ),
        "gap_analysis": (
            "You are an analyst mapping processes that span multiple documents.\n\n"
            "Document A ({doc1}):\n{chunk1}\n\n"
            "Document B ({doc2}):\n{chunk2}\n\n"
            "Task: Identify a process, workflow, or concept that BEGINS in one document and is "
            "COMPLETED, extended, or resolved in the other. Create a question about how this "
            "cross-document process works end-to-end.\n\n"
            "Respond with valid JSON only — no markdown fences:\n"
            '{{"reasoning_type": "gap_analysis", "question": "...", "answer": "..."}}'
        ),
    }

    # ── Self-correction prompt ────────────────────────────────────────────────
    _VERIFY_PROMPT = (
        "Can the following question be fully answered using ONLY ONE of the two documents "
        "below, without any information from the other?\n\n"
        "Question: {question}\n\n"
        "Document A ({doc1}):\n{chunk1}\n\n"
        "Document B ({doc2}):\n{chunk2}\n\n"
        "Answer with ONLY the single word 'yes' or 'no'."
    )

    # ── Few-shot template prompt ──────────────────────────────────────────────
    _TEMPLATE_PROMPT = (
        "You are a Q&A dataset generator. Produce a high-quality question-answer pair "
        "based on the document excerpt provided.\n\n"
        "Here are two examples of the expected quality and format:\n\n"
        "Example 1:\n"
        "  Document: The system uses AES-256 encryption for all data at rest. "
        "Keys are rotated every 90 days automatically.\n"
        '  Output: {{"question": "How does the system protect data at rest and how often '
        'are encryption keys rotated?", "answer": "The system uses AES-256 encryption '
        'for all data at rest. Encryption keys are automatically rotated every 90 days '
        'to minimise exposure risk."}}\n\n'
        "Example 2:\n"
        "  Document: Onboarding requires three steps: account creation, role assignment "
        "by an admin, and a mandatory security training module completion.\n"
        '  Output: {{"question": "What steps must a new user complete during onboarding?", '
        '"answer": "New users must complete three steps in order: (1) create an account, '
        '(2) have a role assigned by an administrator, and (3) complete the mandatory '
        'security training module."}}\n\n'
        "Now generate a Q&A pair for the following excerpt from '{doc_name}':\n\n"
        "{chunk}\n\n"
        "Respond with valid JSON only — no markdown fences:\n"
        '{{"question": "...", "answer": "..."}}'
    )

    def __init__(self, model_name: str = "llama3.2"):
        self.model_name = model_name
        self.client = ollama.Client()

    # ── Internal helpers ──────────────────────────────────────────────────────

    def _chat(self, prompt: str, use_json: bool = False) -> str:
        """Send a single-turn message to Ollama and return the text response."""
        kwargs: Dict = {
            "model": self.model_name,
            "messages": [{"role": "user", "content": prompt}],
        }
        if use_json:
            kwargs["format"] = "json"
        response = self.client.chat(**kwargs)
        return response["message"]["content"].strip()

    @staticmethod
    def _parse_json(text: str) -> Dict:
        """Parse JSON from LLM output, stripping markdown code fences if present."""
        text = re.sub(r'^```(?:json)?\s*', '', text, flags=re.MULTILINE)
        text = re.sub(r'\s*```$', '', text, flags=re.MULTILINE)
        return json.loads(text.strip())

    # ── Generation methods ────────────────────────────────────────────────────

    def generate_multi_doc_qa(
        self,
        chunk1: str,
        chunk2: str,
        doc1_name: str,
        doc2_name: str,
        reasoning_type: str = "synthesis",
    ) -> Optional[Dict]:
        """
        Generate a multi-doc Q&A pair using the specified reasoning pattern.
        Self-corrects up to MAX_RETRIES times if the question can be answered
        from a single document, then accepts the best result.
        """
        if reasoning_type not in self._MULTI_DOC_PROMPTS:
            reasoning_type = "synthesis"

        template = self._MULTI_DOC_PROMPTS[reasoning_type]

        for attempt in range(1, MAX_RETRIES + 1):
            try:
                prompt = template.format(
                    doc1=doc1_name, doc2=doc2_name,
                    chunk1=chunk1, chunk2=chunk2,
                )
                raw = self._chat(prompt, use_json=True)
                qa_data = self._parse_json(raw)

                question = qa_data.get("question", "").strip()
                answer   = qa_data.get("answer", "").strip()

                if not question or not answer:
                    print(f"    ↩ Attempt {attempt}/{MAX_RETRIES}: empty Q/A, retrying…")
                    continue

                # ── Self-correction ───────────────────────────────────────────
                if attempt < MAX_RETRIES:
                    verify = self._VERIFY_PROMPT.format(
                        question=question,
                        doc1=doc1_name, doc2=doc2_name,
                        chunk1=chunk1, chunk2=chunk2,
                    )
                    verdict = self._chat(verify).lower()
                    if verdict.startswith("yes"):
                        print(f"    ↩ Attempt {attempt}/{MAX_RETRIES}: single-doc answerable, retrying…")
                        continue

                # Accept (verified multi-doc, or final attempt)
                return {
                    "method": "multi-doc",
                    "reasoning_type": qa_data.get("reasoning_type", reasoning_type),
                    "question": question,
                    "answer": answer,
                    "documents": [doc1_name, doc2_name],
                }

            except Exception as e:
                print(f"    ❌ Attempt {attempt}/{MAX_RETRIES} error: {e}")

        return None

    def generate_persona_qa(
        self, chunk: str, doc_name: str, persona: Dict
    ) -> Optional[Dict]:
        """Generate a Q&A pair influenced by the given persona."""
        prompt = (
            f"{persona['system_prompt']}\n\n"
            "Based on the document excerpt below, generate a focused question and a detailed answer.\n\n"
            f"Document ({doc_name}):\n{chunk}\n\n"
            "Respond with valid JSON only — no markdown fences:\n"
            '{"question": "...", "answer": "..."}'
        )
        try:
            raw = self._chat(prompt, use_json=True)
            qa_data = self._parse_json(raw)
            return {
                "method": "personas (config)",
                "persona": persona["name"],
                "reasoning_type": persona["name"].lower().replace(" ", "_"),
                "question": qa_data["question"].strip(),
                "answer": qa_data["answer"].strip(),
                "documents": [doc_name],
            }
        except Exception as e:
            print(f"    ❌ Persona Q&A error ({persona['name']}): {e}")
            return None

    def generate_template_qa(self, chunk: str, doc_name: str) -> Optional[Dict]:
        """Generate a Q&A pair using a few-shot representative prompt (no hard-coded strings)."""
        prompt = self._TEMPLATE_PROMPT.format(doc_name=doc_name, chunk=chunk)
        try:
            raw = self._chat(prompt, use_json=True)
            qa_data = self._parse_json(raw)
            return {
                "method": "template",
                "reasoning_type": "single_doc",
                "question": qa_data["question"].strip(),
                "answer": qa_data["answer"].strip(),
                "documents": [doc_name],
            }
        except Exception as e:
            print(f"    ❌ Template Q&A error: {e}")
            return None


# ─────────────────────────────────────────────────────────────────────────────
# OrchestratorQAGenerator  (orchestrator)
# ─────────────────────────────────────────────────────────────────────────────

class OrchestratorQAGenerator:
    """
    Orchestrates the full pipeline:
      1. Load + chunk + embed documents
      2. Find cross-document semantic pairs via DAL
      3. Distribute generation budget: 40% multi-doc | 40% persona | 20% template
    """

    def __init__(
        self,
        personas_path: Optional[str] = None,
        model_name: Optional[str] = None,
    ):
        self.vector_dal = VectorDAL()
        self.doc_processor = DocumentProcessor(vector_dal=self.vector_dal)
        _model = model_name or os.getenv("OLLAMA_MODEL", "llama3.2")
        self.qa_generator  = QAGenerator(model_name=_model)
        self.personas      = PersonaLoader.load(personas_path)
        print(f"🤖 Model: {_model} | Personas: {len(self.personas)}")

    def generate_dataset(self, source_path: str, num_questions: int) -> Dict:
        """Main entry point — returns the full {methods_used, results} payload."""

        # ── Ingestion ─────────────────────────────────────────────────────────
        print(f"\n📂 Loading documents from: {source_path}")
        documents = self.doc_processor.load_documents(source_path)
        if not documents:
            return {"error": "No documents found in the specified path"}

        chunks = self.doc_processor.chunk_documents(documents)
        if not chunks:
            return {"error": "No content could be extracted from documents"}

        print(f"  → {len(documents)} documents | {len(chunks)} chunks")
        embeddings     = self.doc_processor.create_embeddings(chunks)
        semantic_pairs = self.doc_processor.find_semantic_pairs(chunks, embeddings)
        print(f"  → {len(semantic_pairs)} cross-doc semantic pairs (from DAL)")

        # ── Budget allocation ─────────────────────────────────────────────────
        multi_doc_target = max(0, int(num_questions * MULTI_DOC_RATIO))
        persona_target   = max(0, int(num_questions * PERSONA_RATIO))
        template_target  = num_questions - multi_doc_target - persona_target

        results: List[Dict] = []

        # ── 1. Multi-doc (40%) ────────────────────────────────────────────────
        print(f"\n🔀 Multi-doc generation (target: {multi_doc_target})")
        generated_multi = 0
        for i, (idx1, idx2, score) in enumerate(semantic_pairs):
            if generated_multi >= multi_doc_target:
                break
            reasoning_type = REASONING_TYPES[i % len(REASONING_TYPES)]
            doc1 = chunks[idx1].metadata["source"]
            doc2 = chunks[idx2].metadata["source"]
            print(f"  [{i+1}] {doc1} ↔ {doc2} | {reasoning_type} | sim={score:.2f}")
            qa = self.qa_generator.generate_multi_doc_qa(
                chunks[idx1].page_content, chunks[idx2].page_content,
                doc1, doc2, reasoning_type,
            )
            if qa:
                results.append(qa)
                generated_multi += 1

        if generated_multi < multi_doc_target:
            print(f"  ⚠️  Only {generated_multi}/{multi_doc_target} multi-doc pairs available")

        # ── 2. Persona-based (40%) ────────────────────────────────────────────
        print(f"\n🎭 Persona generation (target: {persona_target})")
        generated_persona = 0
        # Skip chunks already heavily used by multi-doc to maximise coverage
        chunk_offset = multi_doc_target * 2
        for i in range(persona_target):
            chunk   = chunks[(chunk_offset + i) % len(chunks)]
            persona = self.personas[i % len(self.personas)]
            print(f"  [{i+1}] persona={persona['name']} | doc={chunk.metadata['source']}")
            qa = self.qa_generator.generate_persona_qa(
                chunk.page_content, chunk.metadata["source"], persona
            )
            if qa:
                results.append(qa)
                generated_persona += 1

        # ── 3. Template (20%) ─────────────────────────────────────────────────
        print(f"\n📋 Template generation (target: {template_target})")
        chunk_offset2 = chunk_offset + persona_target
        for i in range(template_target):
            chunk = chunks[(chunk_offset2 + i) % len(chunks)]
            print(f"  [{i+1}] doc={chunk.metadata['source']}")
            qa = self.qa_generator.generate_template_qa(
                chunk.page_content, chunk.metadata["source"]
            )
            if qa:
                results.append(qa)

        print(f"\n✅ Generation complete: {len(results)}/{num_questions} questions produced")
        return {
            "methods_used": ["personas (config)", "template", "multi-doc"],
            "total_generated": len(results),
            "results": results[:num_questions],
        }


if __name__ == "__main__":
    # Initialize the Orchestrator
    # It will automatically use "llama3.2" for Q&A because we set it as the default
    orchestrator = OrchestratorQAGenerator(personas_path="personas.json")
    
    # Define where your documents are and how many Q&A pairs you want
    SOURCE_DIRECTORY = "./Docs" 
    TARGET_QUESTIONS = 10
    
    # Run the pipeline
    print("🚀 Starting generation pipeline...")
    final_dataset = orchestrator.generate_dataset(
        source_path=SOURCE_DIRECTORY, 
        num_questions=TARGET_QUESTIONS
    )
    
    # Print the final output (or save it to a file)
    import json
    print("\n🎉 Final Dataset:")
    print(json.dumps(final_dataset, indent=2))
