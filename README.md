# Math Solver

Math Solver is a web tutor for typed math problems and photos of equations. It uses Gemini for solutions, Supabase for accounts and chat history, and UniMERNet to turn equation images into LaTeX.

## 1. Download the branch

On GitHub, select the project branch in the branch dropdown, choose **Code → Download ZIP**, and extract the archive. Open a terminal in the extracted folder that contains `app.py` and `requirements.txt`.

If you prefer Git, replace `BRANCH` and `REPOSITORY_URL` with the branch name and the repository's clone URL.

```sh
git clone --branch BRANCH --single-branch REPOSITORY_URL math-solver
cd math-solver
```

## 2. Install dependencies and configure Gemini

Install Python 3.10 and make sure you have internet access for package downloads, Gemini, Supabase, and the browser assets. Git and Git LFS are also needed if you set up image recognition below.

In Windows PowerShell, run these commands from the project folder.

```powershell
py -3.10 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

On macOS or Linux, use `python3.10 -m venv .venv`, then run `.venv/bin/python -m pip install -r requirements.txt`. Use `.venv/bin/python` in place of the Windows Python path in the remaining commands.

Create a file named `.env` beside `app.py` and add your own [Gemini API key](https://ai.google.dev/gemini-api/docs/api-key).

```dotenv
GEMINI_API_KEY=replace_with_your_key
```

Keep `.env` local. The Git ignore rules exclude `.env`, local virtual environments, and the optional UniMERNet checkout and model weights.

## 3. Start the app

Start Flask and keep this terminal running.

```powershell
.\.venv\Scripts\python.exe app.py
```

Open <http://127.0.0.1:5000/> to check that Flask displays **Math Learning Backend is running!**

In a second terminal, from the same project folder, serve the frontend.

```powershell
.\.venv\Scripts\python.exe -m http.server 8000 --bind 127.0.0.1 --directory frontend
```

Open <http://127.0.0.1:8000/>. Sign in or create an account, then send a typed problem such as `3x + 5 = 20`. The frontend uses the Supabase project configured in `frontend/script.js`. Access to that project is required for sign-in and chat storage. If Google sign-in fails locally, try email sign-in or ask the project maintainer to allow the local redirect URL.

## 4. Enable image recognition (optional)

Typed chat can run before you set up the OCR model. If your download is missing the `UniMERNet` directory or it is empty, run this from the project folder to get the [upstream UniMERNet source](https://github.com/opendatalab/UniMERNet).

```sh
git clone https://github.com/opendatalab/UniMERNet.git UniMERNet
```

If `UniMERNet/models/unimernet_small` is missing, download the [UniMERNet Small model](https://huggingface.co/wanderkid/unimernet_small) from the project folder.

```sh
git lfs install
git clone https://huggingface.co/wanderkid/unimernet_small UniMERNet/models/unimernet_small
```

If you already cloned the model and only have a small Git LFS pointer in place of the checkpoint, run `git -C UniMERNet/models/unimernet_small lfs pull` to fetch the weights.

Open `UniMERNet/configs/demo.yaml` and update these three settings. Keep the rest of the YAML intact. Use absolute paths to your copy of the project and forward slashes on Windows.

| YAML setting | Path inside the project folder |
| --- | --- |
| `model.model_config.model_name` | `UniMERNet/models/unimernet_small` |
| `model.pretrained` | `UniMERNet/models/unimernet_small/unimernet_small.pth` |
| `model.tokenizer_config.path` | `UniMERNet/models/unimernet_small` |

Add a second line to `.env`, replacing the example with your own absolute path.

```dotenv
UNIMERNET_CONFIG="C:/Projects/math-solver/UniMERNet/configs/demo.yaml"
```

Restart Flask, then upload a clear photo of an equation. The first upload can take longer because the model loads on demand. Review the recognized LaTeX before choosing **Solve**.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Flask reports a missing Gemini key | Make sure the file is named `.env` and is beside `app.py`. Restart Flask after editing it. |
| Flask starts but chat returns a Gemini error | Check the backend's internet access, your API key and quota, and whether your key can use the models listed in `app.py`. |
| The browser cannot reach the backend | Keep Flask running on port 5000 and open the frontend on port 8000. |
| Image recognition fails | Check `UNIMERNET_CONFIG`, all three paths in `demo.yaml`, and that the checkpoint downloaded in full. See `PROJECT_HANDOFF.md` for the Windows PyArrow issue observed during development. |
