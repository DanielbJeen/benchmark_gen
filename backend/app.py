"""
Main Flask application entry point.
Handles API routes for runs, personas, triggering Langflow workflows, and QA generation.
"""

import os
import requests
from flask import Flask, jsonify, request
from models import db, Run, Persona, Evaluation
from sqlalchemy import text
from dotenv import load_dotenv
from qa_generation import OrchestratorQAGenerator
import tempfile
import shutil

load_dotenv()


DEFAULT_PAYLOAD = {
    "user_profile": {
        "categorization": {
            "categorization_name": "saas-role-categorization",
            "description": "This categorization defines the professional roles, technical backgrounds, and distinct communication needs of end-users interacting with the system.",
            "categories": [
                {"name": "ai_solutions_engineer", "probability": 0.15, "description": "A highly technical user focused on backend architecture, building RAG pipelines, and implementing vector databases."},
                {"name": "security_analyst", "probability": 0.25, "description": "A defense or security professional prioritizing data privacy, threat modeling, and tracking systems like invisible watermarking."},
                {"name": "qa_specialist", "probability": 0.20, "description": "A meticulous user hunting for edge cases, bugs, and system vulnerabilities through rigorous manual testing."},
                {"name": "customer_success", "probability": 0.20, "description": "A user-facing professional looking for quick, easily digestible answers to pass on to end-users or clients."},
                {"name": "c_level_exec", "probability": 0.20, "description": "A high-level decision maker who wants bottom-line summaries, strategic value, and zero technical jargon."}
            ]
        }
    },
    "prompt_pool": {
        "ai_solutions_engineer": "Answer the following question assuming I am a technical engineer. Feel free to provide Python code snippets, and don't hesitate to discuss backend mechanics like Langflow orchestration or pgvector integrations.",
        "security_analyst": "Answer the following question assuming I am a security professional. Emphasize system stability, data privacy, authentication methods, and robust tracking.",
        "qa_specialist": "Answer the following question assuming I am a QA tester. Focus on potential failure points, extreme edge cases, and UI/UX limitations that need addressing.",
        "customer_success": "Answer the following question assuming I am a customer success manager. Keep the tone highly empathetic and provide clear, step-by-step troubleshooting that I can easily copy and paste to a frustrated client.",
        "c_level_exec": "Answer the following question assuming I am a C-Suite executive. Be highly concise, focus strictly on business impact and ROI, and eliminate all technical terminology."
    }
}


def create_app():
    app = Flask(__name__)

    # Configure Database
    LANGFLOW_URL = os.getenv('LANGFLOW_URL')
    db_user = os.getenv('POSTGRES_USER')
    db_password = os.getenv('POSTGRES_PASSWORD')
    db_name = os.getenv('POSTGRES_DB')
    db_host = os.getenv('POSTGRES_HOST') 
    db_port = os.getenv('POSTGRES_PORT')

    app.config['SQLALCHEMY_DATABASE_URI'] = f"postgresql://{db_user}:{db_password}@{db_host}:{db_port}/{db_name}"
    app.config['SQLALCHEMY_TRACK_MODIFICATIONS'] = False

    db.init_app(app)

    # Try to initialize DB, but don't crash if unavailable
    with app.app_context():
        try:
            db.session.execute(text('CREATE EXTENSION IF NOT EXISTS vector'))
            db.session.commit()
            db.create_all()
            print("✅ Database connected and initialized.")
        except Exception as e:
            print(f"⚠️  Database unavailable, running without persistence: {e}")
            db.session.rollback()

    @app.after_request
    def add_cors(response):
        response.headers['Access-Control-Allow-Origin'] = '*'
        response.headers['Access-Control-Allow-Headers'] = 'Content-Type'
        response.headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
        return response

    @app.route('/api/health', methods=['GET'])
    def health_check():
        return jsonify({"status": "ok"}), 200

    @app.route('/api/runs', methods=['GET'])
    def get_runs():
        try:
            runs = Run.query.order_by(Run.timestamp.desc()).all()
            return jsonify([{
                'id': r.id,
                'timestamp': str(r.timestamp),
                'status': r.status,
                'persona_type': r.persona_type,
                'pass_count': r.pass_count,
                'fail_count': r.fail_count
            } for r in runs]), 200
        except Exception:
            return jsonify([]), 200

    @app.route('/api/personas', methods=['GET'])
    def get_personas():
        try:
            personas = Persona.query.all()
            return jsonify([{
                'persona_id': p.persona_id,
                'name': p.name,
                'params': {
                    'probability': p.probability,
                    'description': p.description,
                    'system_prompt': p.system_prompt
                },
                'last_modified': str(p.last_modified)
            } for p in personas]), 200
        except Exception:
            return jsonify([]), 200

    @app.route('/api/trigger-run', methods=['POST', 'OPTIONS'])
    def trigger_run():
        if not hasattr(trigger_run, '_db_ok'):
            trigger_run._db_ok = True

        # Build payload from DB personas, fall back to defaults
        payload = DEFAULT_PAYLOAD
        try:
            personas = Persona.query.all()
            if personas:
                categories = [{"name": p.name, "probability": p.probability, "description": p.description} for p in personas]
                prompt_pool = {p.name: p.system_prompt for p in personas}
                payload = {
                    "user_profile": {"categorization": {"categorization_name": "saas-role-categorization", "description": "Dynamic roles from EvalStream Dashboard", "categories": categories}},
                    "prompt_pool": prompt_pool
                }
        except Exception:
            pass  # Use DEFAULT_PAYLOAD

        try:
            print(f"🚀 Triggering Langflow...")
            response = requests.post(LANGFLOW_URL, json=payload, timeout=120)
            response.raise_for_status()
            data = response.json()
            print(f"✅ Langflow returned {len(data)} results")

            pass_count = 0
            fail_count = 0
            for item in data:
                try:
                    is_pass = int(item.get("Grade", 0) or 0) >= 80
                except (ValueError, TypeError):
                    is_pass = False
                if is_pass:
                    pass_count += 1
                else:
                    fail_count += 1

            # Try to persist to DB if available
            run_id = None
            try:
                new_run = Run(status='success', pass_count=pass_count, fail_count=fail_count)
                db.session.add(new_run)
                db.session.flush()
                for item in data:
                    db.session.add(Evaluation(
                        run_id=new_run.id,
                        question=item.get("Question", ""),
                        jeen_answer=item.get("Jeen Answer", ""),
                        grade=str(item.get("Grade", "")),
                        embedding_method=item.get("Embedding Methods", "")
                    ))
                db.session.commit()
                run_id = new_run.id
                print(f"✅ Persisted run {run_id} to database.")
            except Exception as db_err:
                print(f"⚠️  Could not persist to DB: {db_err}")
                db.session.rollback()

            return jsonify({
                "message": "Run completed successfully",
                "run_id": run_id,
                "pass_count": pass_count,
                "fail_count": fail_count,
                "total": len(data),
                "results": data
            }), 200

        except Exception as e:
            print(f"❌ Langflow error: {e}")
            return jsonify({"error": str(e)}), 500

    @app.route('/generate', methods=['POST'])
    def generate_qa():
        """Generate synthetic Q&A dataset from uploaded documents."""
        temp_dir = None
        try:
            # Check if this is a form-data request
            if 'multipart/form-data' not in request.content_type:
                return jsonify({"error": "Expected multipart/form-data payload"}), 400

            num_questions = int(request.form.get('num_questions', 10))
            files = request.files.getlist('files')

            if not files or len(files) == 0 or all(f.filename == '' for f in files):
                return jsonify({"error": "No files uploaded"}), 400

            if num_questions <= 0:
                return jsonify({"error": "num_questions must be a positive integer"}), 400

            # Create a temporary directory to save uploaded files
            temp_dir = tempfile.mkdtemp()
            for file in files:
                if file.filename:
                    file_path = os.path.join(temp_dir, file.filename)
                    file.save(file_path)

            generator = OrchestratorQAGenerator()
            result = generator.generate_dataset(temp_dir, num_questions)

            if "error" in result:
                return jsonify(result), 400

            return jsonify(result), 200

        except Exception as e:
            print(f"❌ Generation error: {e}")
            return jsonify({"error": str(e)}), 500
        finally:
            # Clean up the temporary directory
            if temp_dir and os.path.exists(temp_dir):
                try:
                    shutil.rmtree(temp_dir)
                except Exception as e:
                    print(f"⚠️  Could not remove temp dir {temp_dir}: {e}")

    return app


if __name__ == '__main__':
    app = create_app()
    app.run(debug=True, port=5000)
