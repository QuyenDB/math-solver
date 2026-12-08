import json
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
    "You are a math solver and tutor. Keep explanations concise and start directly. "
    "Enclose every LaTeX expression in $...$ for inline math or $$...$$ for display math, "
    "including matrices and expressions in JSON fields such as final_answer. "
    "Keep sentences in plain prose outside math delimiters; reserve \\text{} for short labels inside formulas. "
    "Use compact Markdown tables for results that naturally have rows and columns, such as value lists, "
    "comparisons, and numeric matrices. For a relation on a finite set, show a labeled 0–1 matrix with "
    "the source elements as row headers and destination elements as column headers. Show each relation "
    "power in its own table, with the same labels in every table, including isolated elements. "
    "Keep a single value or equation as ordinary math. "
    "Reply in the same language the user writes in (Default is English unless otherwise specified). "
    "If the problem came from OCR and looks garbled, say how you interpreted it."
)

CHAT_MODES = {
    "auto": (
        "Use the chat history to decide whether the latest user turn introduces a new, standalone math exercise "
        "and asks you to solve it, explicitly or implicitly. Only then set needs_solution to true and leave "
        "answer empty. A newly submitted equation or problem statement, including one from an image, can be "
        "a new exercise even without an explicit request to solve it. "
        "Set needs_solution to false and reply directly for all follow-ups about a problem already in the chat. "
        "Examples include explaining a term or step, asking why a calculation works, giving a hint, continuing "
        "a solution, checking a proposed answer, or correcting or redoing an earlier solution. "
        "Answer the specific follow-up without restarting the whole solution unless asked. For a concept question "
        "or greeting, answer directly. If the request is ambiguous, ask a short clarifying question in answer "
        "and set needs_solution to false.",
        {
            "type": "object",
            "properties": {"needs_solution": {"type": "boolean"}, "answer": {"type": "string"}},
            "required": ["needs_solution", "answer"],
        },
    ),
    "answer": (
        "In answer, give only the final result and any conditions needed for correctness. "
        "Start with the result itself. Omit introductions, problem restatements, methods, hints, "
        "derivation, and intermediate calculations. If a result cannot be determined, say so briefly.",
        {
            "type": "object",
            "properties": {"answer": {"type": "string"}},
            "required": ["answer"],
        },
    ),
    "steps": (
        "Put each distinct reasoning step or hint in a separate item in steps, in order. "
        "Write the items as short explanations without step headings. "
        "Do not state the final result or fully evaluate the last expression in any step. "
        "Put the final result only in final_answer. If clarification is needed, use an empty steps list "
        "and ask the question in final_answer.",
        {
            "type": "object",
            "properties": {
                "steps": {"type": "array", "items": {"type": "string"}},
                "final_answer": {"type": "string"},
            },
            "required": ["steps", "final_answer"],
        },
    ),
    "everything": (
        "Show the full solution with concise numbered steps and state the final answer.",
        None,
    ),
}

# 3. Home route
@app.route("/")
def home():
    return "Math Learning Backend is running!"

# AI response + OCR
@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.get_json() or {}
    history = data.get("history", [])  # [{role: "user"|"model", text: "..."}]
    mode = data.get("mode", "everything")
    if not isinstance(mode, str) or mode not in CHAT_MODES:
        return jsonify({"error": "Unknown solution mode"}), 400
    instruction, schema = CHAT_MODES[mode]
    config = types.GenerateContentConfig(system_instruction=f"{SYSTEM_PROMPT} {instruction}")
    if schema:
        config.response_mime_type = "application/json"
        config.response_json_schema = schema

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
                    config=config,
                )
                if schema:
                    return jsonify(json.loads(response.text))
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
