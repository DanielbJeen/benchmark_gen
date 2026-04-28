import numpy as np
from typing import List, Tuple, Optional
from sqlalchemy import create_engine, Column, Integer, Text, String, ForeignKey, select, func
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from pgvector.sqlalchemy import Vector # Requires: pip install pgvector

Base = declarative_base()

class DocumentChunk(Base):
    """Table schema for storing text chunks and their embeddings."""
    __tablename__ = 'document_chunks'

    id = Column(Integer, primary_key=True)
    source_name = Column(String(255))
    content = Column(Text)
    # 384 is the dimension for 'all-MiniLM-L6-v2'
    embedding = Column(Vector(384)) 

class VectorDAL:
    """Versatile DAL for Vector Storage and Retrieval using SQLAlchemy."""

    def __init__(self, connection_string: Optional[str] = None):
        if connection_string is None:
            import os
            from dotenv import load_dotenv
            load_dotenv()
            db_user = os.getenv('POSTGRES_USER', 'postgres')
            db_password = os.getenv('POSTGRES_PASSWORD', 'password')
            db_name = os.getenv('POSTGRES_DB', 'postgres')
            db_host = os.getenv('POSTGRES_HOST', 'localhost') 
            db_port = os.getenv('POSTGRES_PORT', '5432')
            connection_string = os.getenv('DATABASE_URL', f"postgresql://{db_user}:{db_password}@{db_host}:{db_port}/{db_name}")
            
        self.engine = create_engine(connection_string)
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine)

    def save_embeddings(self, chunks: List, embeddings: np.ndarray):
        """Saves chunks and their corresponding vectors to the DB, replacing old chunks for the same source."""
        with self.Session() as session:
            sources = set(chunk.metadata.get("source", "unknown") for chunk in chunks)
            if sources:
                session.query(DocumentChunk).filter(DocumentChunk.source_name.in_(sources)).delete(synchronize_session=False)
            
            for i, chunk in enumerate(chunks):
                db_chunk = DocumentChunk(
                    source_name=chunk.metadata.get("source", "unknown"),
                    content=chunk.page_content,
                    embedding=embeddings[i].tolist()
                )
                session.add(db_chunk)
            session.commit()
            print(f"  💾 Saved {len(chunks)} chunks to PostgreSQL (replaced old chunks if any).")

    def find_semantic_pairs(self, threshold: float = 0.3) -> List[Tuple[int, int, float]]:
        """
        Performs a cross-document similarity join.
        Returns pairs of IDs and their cosine similarity score.
        """
        results = []
        with self.Session() as session:
            # SQLAlchemy/pgvector syntax for cosine similarity
            # 1 - <=> is the cosine similarity
            c1 = DocumentChunk.__table__.alias('c1')
            c2 = DocumentChunk.__table__.alias('c2')
            
            stmt = select(
                c1.c.id, 
                c2.c.id, 
                (1 - c1.c.embedding.cosine_distance(c2.c.embedding)).label("sim")
            ).where(
                c1.c.source_name != c2.c.source_name, # Cross-document only
                (1 - c1.c.embedding.cosine_distance(c2.c.embedding)) >= threshold
            ).order_by(func.random()).limit(50) # Limit to avoid massive joins

            raw_pairs = session.execute(stmt).all()
            
            # Convert DB IDs to indices if necessary, or return as is
            return [(r[0], r[1], float(r[2])) for r in raw_pairs]

    def get_chunk_by_id(self, chunk_id: int) -> Optional[DocumentChunk]:
        """Retrieve a single document chunk by its ID."""
        with self.Session() as session:
            return session.query(DocumentChunk).filter_by(id=chunk_id).first()

    def get_chunks_by_source(self, source_name: str) -> List[DocumentChunk]:
        """Retrieve all chunks belonging to a specific source document."""
        with self.Session() as session:
            return session.query(DocumentChunk).filter_by(source_name=source_name).all()

    def delete_chunks_by_source(self, source_name: str):
        """Delete all chunks for a specific document."""
        with self.Session() as session:
            deleted_count = session.query(DocumentChunk).filter_by(source_name=source_name).delete()
            session.commit()
            print(f"  🗑️ Deleted {deleted_count} chunks for {source_name}.")

    def clear_all_chunks(self):
        """Delete all document chunks from the database."""
        with self.Session() as session:
            deleted_count = session.query(DocumentChunk).delete()
            session.commit()
            print(f"  🗑️ Cleared all {deleted_count} chunks from database.")

    def search_similar_chunks(self, embedding: np.ndarray, limit: int = 5) -> List[Tuple[DocumentChunk, float]]:
        """Find the most similar chunks to a given embedding vector."""
        with self.Session() as session:
            stmt = select(
                DocumentChunk,
                (1 - DocumentChunk.embedding.cosine_distance(embedding.tolist())).label("sim")
            ).order_by(
                DocumentChunk.embedding.cosine_distance(embedding.tolist())
            ).limit(limit)
            
            results = session.execute(stmt).all()
            return [(r[0], float(r[1])) for r in results]