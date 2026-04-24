"""
Database models for the benchmarking backend using Flask-SQLAlchemy and pgvector.
"""

from flask_sqlalchemy import SQLAlchemy
from pgvector.sqlalchemy import Vector
from datetime import datetime, timezone
import uuid

db = SQLAlchemy()

class Run(db.Model): 
    __tablename__ = 'runs'
    id = db.Column(db.String, primary_key=True, default=lambda: str(uuid.uuid4()))
    timestamp = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc))
    status = db.Column(db.String, default='pending') # pending, success, failed
    persona_type = db.Column(db.String)
    pass_count = db.Column(db.Integer, default=0)
    fail_count = db.Column(db.Integer, default=0)

class Persona(db.Model):
    __tablename__ = 'personas'
    persona_id = db.Column(db.String, primary_key=True, default=lambda: str(uuid.uuid4()))
    name = db.Column(db.String, unique=True, nullable=False)
    probability = db.Column(db.Float, default=0.0)
    description = db.Column(db.Text)
    system_prompt = db.Column(db.Text)
    last_modified = db.Column(db.DateTime, default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

class Evaluation(db.Model):
    __tablename__ = 'evaluations'
    id = db.Column(db.String, primary_key=True, default=lambda: str(uuid.uuid4()))
    run_id = db.Column(db.String, db.ForeignKey('runs.id'))
    question = db.Column(db.Text)
    discriminator_answer = db.Column(db.Text)
    jeen_answer = db.Column(db.Text)
    grade = db.Column(db.String) # pass or fail
    latency_ms = db.Column(db.Float)
    embedding_method = db.Column(db.String)
    # Using pgvector with 1536 dimensions as typical for OpenAI embeddings. 
    # This might need to be adjusted based on the specific embedding model used.
    question_embedding = db.Column(Vector(1536)) 
    answer_embedding = db.Column(Vector(1536))
