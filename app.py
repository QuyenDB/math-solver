import os
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
from google import genai
from google.genai import types
import time
from ocr import image_to_latex

load_dotenv()  # reads GEMINI_API_KEY from the .env file

# 1. Create Flask application
app = Flask(__name__)

# 2. Enable CORS
CORS(app)

# Setup Gemini
API_KEY = os.environ.get("GEMINI_API_KEY")
if not API_KEY:
    raise SystemExit("Missing GEMINI_API_KEY. Create a .env file containing: GEMINI_API_KEY=your_key")

client = genai.Client(api_key=API_KEY)
MODELS = ["gemini-3.5-flash-lite", "gemini-3.8-flash"]  # main model first, backup second


SYSTEM_PROMPT = (
    "You are a math solver and tutor. Solve problems step by step, no long explainations at the start, just start short steps instantly. "
    "Write all math in LaTeX, using $...$ for inline and $$...$$ for display. "
    "Reply in the same language the user writes in (Default is English unless otherwise specified). "
    "If the problem came from OCR and looks garbled, say how you interpreted it."
)

# 3. Home route
@app.route("/")
def home():
    return "Math Learning Backend is running!"

# AI response + OCR
@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.get_json() or {}
    history = data.get("history", [])  # [{role: "user"|"model", text: "..."}]

    contents = [
        types.Content(role=m["role"], parts=[types.Part(text=m["text"])])
        for m in history if m.get("text")
    ]
    if not contents:
        return jsonify({"error": "Empty message"}), 400

    last_error = "Unknown error"
    for model in MODELS:
        for attempt in range(3):
            try:
                response = client.models.generate_content(
                    model=model,
                    contents=contents,
                    config=types.GenerateContentConfig(system_instruction=SYSTEM_PROMPT),
                )
                return jsonify({"answer": response.text})
            except Exception as e:
                last_error = str(e)
                # Only retry when the server is busy; other errors won't fix themselves
                if "503" in last_error or "UNAVAILABLE" in last_error or "429" in last_error:
                    time.sleep(2 * (attempt + 1))   # wait 2s, 4s, 6s
                    continue
                break  # a different error: skip to the next model
            
    return jsonify({"error": "Gemini is busy right now. Please try again. (" + last_error[:150] + ")"}), 503


@app.route("/api/ocr", methods=["POST"])
def ocr():
    data = request.get_json() or {}
    image = data.get("image")
    if not image:
        return jsonify({"error": "No image received"}), 400
    try:
        return jsonify({"latex": image_to_latex(image)})
    except Exception as e:
        return jsonify({"error": str(e)}), 500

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
