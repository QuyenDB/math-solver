# Math Solver project handoff

Math Solver is a university project for a second-year computer science team. It is a web tutor that accepts a typed problem or a photo, lets students choose how much of the solution to reveal, and provides short glossary notes inside tutor replies. This handoff records the implementation and gives the team examples to use when writing the report or explaining the code in a presentation.

## Architecture and responsibilities

| File or service | Responsibility |
| --- | --- |
| [frontend/index.html](frontend/index.html) | Defines the chat, composer, course navigation, and glossary notes region. |
| [frontend/style.css](frontend/style.css) | Styles the chat, solution buttons, notes, and tables. On wide screens, opening notes reserves space to the right of the chat. |
| [frontend/script.js](frontend/script.js) | Handles browser events, chat history, OCR review, solution mode controls, and rendering. |
| [app.py](app.py) | Runs Flask and exposes POST endpoints for chat and OCR. The chat endpoint calls Gemini with the instructions for the selected mode. |
| [ocr.py](ocr.py) | Decodes and preprocesses images, then runs the local UniMERNet model to produce LaTeX. |
| Supabase | Provides sign-in and stores courses, chats, messages, and uploaded attachments. |
| Gemini and KaTeX | Gemini generates explanations. KaTeX typesets formulas in the browser. |

**Algebra and Calculus are course categories.** A chat is associated with a course through `course_id`. The browser sends message history and a solution mode to Flask. Both categories use the same tutor instructions and Gemini model configuration, so either category can handle the other subject. Earlier messages in the same chat can influence the reply.

## Code walkthrough

### 1. Sending a problem and choosing a solution mode

1. `sendMessage()` in `frontend/script.js` reads the text and attachments, creates a chat when needed, and saves the user message. `buildHistory()` converts stored messages into user and model turns for Gemini.
2. `askGemini()` requests `mode: "auto"` via `requestGemini()`. In `app.py`, `chat()` uses the conversation to decide whether the latest turn is a new standalone problem. The structured response contains `needs_solution` and `answer`.
3. For a new problem, `showSolutionChoices()` offers **Answer only**, **Step-by-step**, and **Everything**. A question about the current problem, a request for a hint, or a request to explain or recheck a step gets a direct reply.
4. **Answer only** asks Gemini for the result and any necessary conditions. **Everything** asks for the full solution. For **Step-by-step**, Flask requests a structured list of steps plus a separate final answer.
5. `showGuidedSolution()` displays the first step and advances an index on each **Next** click. The final answer has its own click. Gemini generates the steps together, while the browser controls what is shown and saves each part only when it is revealed. The remaining steps are held in browser memory for the current page session.

An example for the presentation is to enter `3x + 5 = 20`, select **Step-by-step**, and ask why subtracting 5 from both sides is allowed. This demonstrates both the reveal mechanism and the distinction between a new problem and a follow-up.

### 2. Recognizing a photo

1. The browser sends an image as Base64 in a JSON request to `/api/ocr`. The Flask endpoint in `app.py` calls `image_to_latex()` in `ocr.py`.
2. `_open_image()` decodes the image with Pillow and places transparency on a white background. `preprocess()` estimates the paper brightness, reduces shadows, improves contrast, and adds a margin.
3. `_load()` reads the UniMERNet configuration, loads the checkpoint and image processor, and chooses a GPU if available. The model loads lazily on the first OCR request. A lock serializes model initialization and prediction, and subsequent requests reuse the loaded model.
4. `showOCRReview()` lets the user compare the preview with the image and edit the recognized LaTeX before choosing **Solve**. `renderOCRPreview()` tries KaTeX and falls back to readable text when parsing fails. The edit field keeps the original recognition available. After confirmation, `buildHistory()` attaches the recognized math to the preceding user turn.

An example for the presentation is a photo of `2 + 2 = 4`. The local OCR endpoint returned that exact LaTeX during testing. OCR supplies the transcription, and Gemini handles the mathematical explanation.

### 3. Rendering replies and making long answers readable

`setAIText()` is the main entry point for rendering new and saved tutor messages. It routes saved OCR messages to the OCR preview. For ordinary replies, `renderMarkdown()` protects code and formulas before escaping the rest of the text and applying formatting. KaTeX then renders the formulas. The renderer also handles common formatting problems such as missing math delimiters, bare matrix notation, and long LaTeX statements that mix words with equations.

- `renderMarkdownTables()` displays Markdown tables with header cells and supports formulas inside cells.
- `renderNumericMatrix()` turns rectangular numeric LaTeX matrices into tables even when Gemini returns matrix notation.
- `findRelationAnswer()` and `parseRelationMatrices()` recognize relation results written as ordered-pair sets, including a **Final Answer** section inside a longer explanation. `renderRelationMatrices()` builds a labeled 0–1 table for each result. A cell is 1 exactly when its row–column pair is in the relation.

Use `R = {(1, 2), (2, 3)}` on `{1, 2, 3}` when explaining the table rule. In the table for `R`, row 1 column 2 and row 2 column 3 are 1. The table for `R²` has a 1 at row 1 column 3. The table renderer displays the supplied pairs. Checking whether Gemini computed the correct pairs is a separate mathematical step.

### 4. Opening glossary notes

The `mathGlossary` array stores 38 entries, each with a matching pattern, title, definition, and example. The Markdown renderer wraps recognized words in buttons after protecting formulas and code. The buttons blend into the text and highlight on hover or keyboard focus.

A click handler on the chat container opens the corresponding card. `openMathNotes`, a JavaScript `Map`, tracks open cards by glossary entry. New cards enter from the bottom and push earlier cards upward. Reclicking a term jumps to its existing note, and closing one card leaves the others open. Existing notes clear when switching chats. Useful demonstration terms include **define**, **reflexive transitive closure**, **Cramer’s rule**, and **chain rule**.

## Setup and fixes to record

| What happened | What changed |
| --- | --- |
| PowerShell could not launch `pip.exe`, and the original environment used Python 3.15. | Installed Python 3.10 and created `.venv310`. Installed dependencies with the environment’s interpreter using `python -m pip`. |
| UniMERNet needed a local checkpoint and configuration. | Cloned UniMERNet, downloaded `unimernet_small` with Git LFS, configured its checkpoint and tokenizer paths in `UniMERNet/configs/demo.yaml`, and pointed `UNIMERNET_CONFIG` to that file. |
| Gemini displayed a busy message when the local Flask process could not connect. | Restarted Flask with outbound network access. A live request to `/api/chat` returned a Gemini reply. |
| Windows blocked a PyArrow DLL imported through UniMERNet’s evaluation package. | Moved the evaluation import to the training metric code in the installed copy inside `.venv310`. Local inference could then run without loading PyArrow. Reinstalling UniMERNet overwrites that local patch. |
| Long final answers showed raw LaTeX or dense ordered pairs. | Added formula recovery and table rendering for new and saved replies. |
| Some malformed OCR output appeared as an unreadable red block. | Used a shared OCR preview that renders valid formulas and presents a plain-text fallback for invalid syntax. |

From the project folder, start the configured backend with `.\.venv310\Scripts\python.exe app.py` and open [frontend/index.html](frontend/index.html). Flask listens on `127.0.0.1:5000`. Configuration lives in `.env`. Refer to the variable names in a report or screen recording and keep their secret values out of the material.

## Report and presentation outline

1. **Problem and audience.** Students need to check answers or get hints at their own pace.
2. **Architecture.** Trace one browser request through Flask and Gemini, then explain the separate local OCR path and the role of Supabase.
3. **Implementation.** Present `sendMessage()`, `chat()`, and `showGuidedSolution()` as a single feature walkthrough. Explain what data goes in, what comes back, and where the state lives.
4. **Demonstration.** Enter an equation, choose **Step-by-step**, ask a follow-up, and open two glossary notes. Show a saved relation answer as 0–1 tables and upload an image to demonstrate OCR review.
5. **Testing and limitations.** Discuss verified examples and observed failures. The menu depends on Gemini classifying the latest turn. Revealed steps are saved while unrevealed steps are lost on refresh. OCR can misread photos, and Gemini can produce mathematically incorrect answers.

When presenting a function, explain its **input**, the **decision or transformation** it performs, and its **output**. For example, `showGuidedSolution()` takes an array of steps and a final answer, tracks the current index, and adds one message to the chat per click. Distinguish the team’s work integrating and presenting model outputs from the pretrained models the project uses.
