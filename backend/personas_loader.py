
import os
import re
from typing import List, Dict, Optional


class PersonaLoader:
    """Loads and parses personas from a markdown config file."""

    DEFAULT_PERSONAS = [
        { 
            "name": "Legal Auditor",
            "description": "A legal professional focused on compliance and regulatory frameworks.",
            "system_prompt": (
                "As a legal auditor, focus on compliance requirements, contractual obligations, "
                "regulatory frameworks, liability exposure, and legal implications. Ask pointed "
                "questions about policy adherence, due diligence gaps, and risk mitigation."
            ),
        },
        {
            "name": "Technical Expert",
            "description": "A senior engineer who scrutinizes implementation details and architecture.",
            "system_prompt": (
                "As a technical expert, emphasize implementation specifics, system architecture, "
                "performance considerations, and engineering tradeoffs. Use precise terminology, "
                "probe edge cases, and focus on the 'how' rather than the 'what'."
            ),
        },
        {
            "name": "Business Analyst",
            "description": "A business professional focused on processes, efficiency, and ROI.",
            "system_prompt": (
                "As a business analyst, focus on business processes, operational efficiency, "
                "cost implications, measurable outcomes, and strategic impact. Frame questions "
                "around value delivered, process bottlenecks, and improvement opportunities."
            ),
        },
    ]

    @classmethod
    def load(cls, personas_path: Optional[str] = None) -> List[Dict]:
        """Load personas from a markdown file, falling back to defaults."""
        if not personas_path or not os.path.exists(personas_path):
            print(f"⚠️  Personas file not found at '{personas_path}', using built-in defaults.")
            return cls.DEFAULT_PERSONAS
        try:
            with open(personas_path, 'r', encoding='utf-8') as f:
                content = f.read()
            personas = cls._parse_markdown(content)
            print(f"✅ Loaded {len(personas)} personas from '{os.path.basename(personas_path)}'")
            return personas
        except Exception as e:
            print(f"⚠️  Failed to parse personas file: {e}. Using built-in defaults.")
            return cls.DEFAULT_PERSONAS

    @classmethod
    def _parse_markdown(cls, content: str) -> List[Dict]:
        """
        Parse personas from markdown.
        Each persona is a ## heading followed by bullet lines:
          - **description**: ...
          - **system_prompt**: ...
        """
        personas = []
        # Split on level-2 headings (## Persona Name)
        sections = re.split(r'\n##\s+', '\n' + content)
        for section in sections[1:]:
            lines = section.strip().splitlines()
            name = lines[0].strip().lstrip('#').strip()
            persona: Dict[str, str] = {"name": name, "description": "", "system_prompt": ""}
            for line in lines[1:]:
                m = re.match(r'\s*[-*]?\s*\*\*(\w[\w\s]*)\*\*:\s*(.*)', line)
                if m:
                    key   = m.group(1).strip().lower().replace(" ", "_")
                    value = m.group(2).strip()
                    if key in ("description", "system_prompt"):
                        persona[key] = value
            if persona["name"] and (persona["description"] or persona["system_prompt"]):
                personas.append(persona)
        return personas if personas else cls.DEFAULT_PERSONAS

