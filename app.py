
from flask import Flask, jsonify
from flask_cors import CORS

# 1. Create Flask application
app = Flask(__name__)

# 2. Enable CORS
CORS(app)

# 3. Home route
@app.route("/")
def home():
    return "Math Learning Backend is running!"

# 4. Calculus API
@app.route("/api/calculus", methods=["GET"])
def get_calculus():
    return jsonify({
        "subject": "Calculus",
        "topics": [
            "Limits",
            "Derivatives",
            "Integrals",
            "Series"
        ]
    })

# 5. Algebra API
@app.route("/api/algebra", methods=["GET"])
def get_algebra():
    return jsonify({
        "subject": "Algebra",
        "topics": [
            "Equations",
            "Matrices",
            "Vectors",
            "Linear Algebra"
        ]
    })

# 6. Run server
if __name__ == "__main__":
    app.run(debug=True)
