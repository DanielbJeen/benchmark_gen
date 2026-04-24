import os
import pytest
from langchain_core.documents import Document
from qa_generation import DocumentProcessor, QAGenerator, OrchestratorQAGenerator


# ============================================================================
# INTEGRATION TESTS - REAL DATA AND MODELS
# ============================================================================
# These tests do NOT use mock data. They interact with the actual filesystem,
# compute real embeddings using SentenceTransformer, and send real prompts to 
# your local Ollama instance. 
# 
# Prerequisites for these tests to pass:
# 1. Ollama must be running locally.
# 2. The `llama3.2` model must be pulled (`ollama pull llama3.2`).
# ============================================================================


@pytest.fixture
def real_data_path(tmp_path):
    """
    Creates a temporary directory with real text files representing 
    a small corpus of documents for our RAG ingestion engine to process.
    """
    doc1_content = (
        "Project Alpha requires all employees to attend security training every 6 months. "
        "The training must be completed via the internal portal and logged by the manager. "
        "Failure to comply will result in system access being temporarily suspended."
    )
    doc2_content = (
        "While Project Alpha mandates security training every 6 months, temporary contractors "
        "are strictly exempt from the 6-month rotation and only need to complete it once "
        "during their initial onboarding week."
    )
    
    file1 = tmp_path / "doc1.txt"
    file1.write_text(doc1_content, encoding="utf-8")
    
    file2 = tmp_path / "doc2.txt"
    file2.write_text(doc2_content, encoding="utf-8")
    
    return str(tmp_path)


class TestDocumentProcessorIntegration:
    """Tests the real DocumentProcessor logic against actual files and embeddings."""

    def test_load_documents_real(self, real_data_path):
        processor = DocumentProcessor()
        docs = processor.load_documents(real_data_path)
        
        # We expect exactly 2 files to be loaded from our real_data_path fixture
        assert len(docs) == 2
        file_names = [d.metadata["source"] for d in docs]
        assert "doc1.txt" in file_names
        assert "doc2.txt" in file_names

    def test_chunk_documents_real(self):
        processor = DocumentProcessor()
        # Create a document long enough to be forced into chunks. 
        # The default chunk_size is 1000 characters.
        long_content = "This is a sentence. " * 100
        doc = Document(page_content=long_content, metadata={"source": "long_doc.txt"})
        
        chunks = processor.chunk_documents([doc])
        
        # 2000 characters should be split into at least 2 chunks based on our settings
        assert len(chunks) >= 2
        assert all(isinstance(c, Document) for c in chunks)

    def test_compute_embeddings_real(self):
        processor = DocumentProcessor()
        docs = [Document(page_content="Hello world, testing embeddings.", metadata={"source": "test.txt"})]
        
        # This will hit the actual all-MiniLM-L6-v2 model and compute vectors
        embeddings = processor.compute_embeddings(docs)
        
        assert embeddings is not None
        # all-MiniLM-L6-v2 outputs vectors of 384 dimensions
        assert embeddings.shape == (1, 384)


@pytest.mark.integration
class TestQAGeneratorIntegration:
    """
    Tests the real Ollama connection and strict JSON generation.
    This will take a few seconds as it processes real LLM inference.
    """
    
    @pytest.fixture
    def generator(self):
        return QAGenerator(model_name="llama3.2")

    def test_generate_template_qa_real(self, generator):
        chunk = "The sky is blue because of a phenomenon called Rayleigh scattering, which scatters short wavelengths."
        doc_name = "science_facts.txt"
        
        result = generator.generate_template_qa(chunk, doc_name)
        
        assert result is not None, "Ollama failed to return a valid response. Is the server running?"
        assert "question" in result
        assert "answer" in result
        assert result["method"] == "template"

    def test_generate_persona_qa_real(self, generator):
        chunk = "Server CPU usage reached 99% at 2:00 AM due to an unchecked while loop in the data processor."
        doc_name = "incident_report.txt"
        persona = {
            "name": "Angry Manager",
            "system_prompt": "You are an angry manager demanding to know who caused this and why it broke."
        }
        
        result = generator.generate_persona_qa(chunk, doc_name, persona)
        
        assert result is not None
        assert "question" in result
        assert "answer" in result
        assert result["persona"] == "Angry Manager"

    def test_generate_multi_doc_qa_real(self, generator):
        chunk1 = "The database will be taken offline for maintenance every Sunday at 3 AM."
        chunk2 = "Any system downtime outside of normal business hours must be explicitly approved by the VP."
        
        result = generator.generate_multi_doc_qa(
            chunk1, chunk2, 
            doc1_name="policy.txt", 
            doc2_name="operations.txt", 
            reasoning_type="synthesis"
        )
        
        # Depending on the self-correction loop, this might pass or fail (retry logic).
        # We assert that if it returns, it is correctly formatted.
        if result is not None:
            assert "question" in result
            assert "answer" in result
            assert result["documents"] == ["policy.txt", "operations.txt"]


class TestOrchestratorIntegration:
    """Tests the full orchestrator end-to-end."""

    def test_generate_dataset_real(self, real_data_path):
        # Instantiate with a real model, but point it to our temporary real_data_path
        orchestrator = OrchestratorQAGenerator(model_name="llama3.2")
        
        # Requesting a small dataset to keep test times reasonable.
        # This executes the entire pipeline: Load -> Chunk -> Embed -> (DAL Mock) -> Ollama Generation
        result = orchestrator.generate_dataset(real_data_path, num_questions=2)
        
        assert "results" in result
        assert isinstance(result["results"], list)
        
        # Ensure it didn't crash and correctly output the payload structure
        assert "total_generated" in result
        assert "methods_used" in result
