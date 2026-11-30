"""UniMERNet wrapper: image (base64) -> LaTeX string.

The model is loaded lazily on the first request (it takes a while),
then kept in memory for every request after that.
"""
import argparse
import base64
import io
import os
import threading
import numpy as np
from PIL import Image, ImageFilter, ImageOps

_lock = threading.Lock()
_model = None
_processor = None
_device = None


def _load():
    global _model, _processor, _device
    if _model is not None:
        return

    # Imported here so the chat still works even if UniMERNet isn't installed yet
    import torch
    from unimernet.common.config import Config
    import unimernet.tasks as tasks
    from unimernet.processors import load_processor

    cfg_path = os.environ.get("UNIMERNET_CONFIG")
    if not cfg_path or not os.path.exists(cfg_path):
        raise RuntimeError(
            "UNIMERNET_CONFIG is missing or wrong. Put the full path to "
            "UniMERNet's configs/demo.yaml in your .env file."
        )

    _device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    cfg = Config(argparse.Namespace(cfg_path=cfg_path, options=None))
    task = tasks.setup_task(cfg)
    _model = task.build_model(cfg).to(_device)
    _processor = load_processor(
        "formula_image_eval",
        cfg.config.datasets.formula_rec_eval.vis_processor.eval,
    )


def _open_image(data_url):
    """Decode a base64 data URL; put transparent images on a white background."""
    if "," in data_url:
        data_url = data_url.split(",", 1)[1]
    img = Image.open(io.BytesIO(base64.b64decode(data_url)))

    if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
        img = img.convert("RGBA")
        background = Image.new("RGBA", img.size, (255, 255, 255, 255))
        background.alpha_composite(img)
        img = background

    return img.convert("RGB")

# Set OCR_PREPROCESS=0 in .env to switch the cleanup off (handy for comparing)

def preprocess(img):
    """Make photos look like clean scans: white paper, dark ink, small margin."""
    gray = ImageOps.grayscale(img)
    w, h = gray.size

    print("preprocess on")

    # Estimate the paper brightness (shadows, gray paper) on a small copy.
    # The max filter erases thin ink strokes so only the paper remains.
    small = gray.resize((max(w // 8, 8), max(h // 8, 8)), Image.Resampling.BILINEAR)
    small = small.filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(4))
    paper = np.asarray(small.resize((w, h), Image.Resampling.BILINEAR), dtype=np.float32)

    # Divide the paper out: paper becomes ~1.0 (white), ink stays dark
    norm = np.clip(np.asarray(gray, dtype=np.float32) / np.maximum(paper, 1.0), 0.0, 1.0)

    # Stretch contrast: darkest ink -> black, anything paper-like -> white
    lo = float(np.percentile(norm, 0.5))
    hi = 0.92
    if hi - lo < 0.15:       # almost no ink or already clean: just keep it as is
        out = norm
    else:
        out = np.clip((norm - lo) / (hi - lo), 0.0, 1.0)

    clean = Image.fromarray((out * 255).astype(np.uint8)).convert("RGB")

    # White margin around the formula
    margin = max(16, int(0.05 * max(w, h)))
    padded = Image.new("RGB", (w + 2 * margin, h + 2 * margin), (255, 255, 255))
    padded.paste(clean, (margin, margin))
    return padded

def image_to_latex(data_url):
    import torch

    img = _open_image(data_url)

    # Read at call time so a change in .env is picked up after a restart
    if os.environ.get("OCR_PREPROCESS", "1") != "0":
        img = preprocess(img)

    with _lock:  # one prediction at a time
        _load()
        tensor = _processor(img).unsqueeze(0).to(_device)
        with torch.no_grad():
            output = _model.generate({"image": tensor})

    return output["pred_str"][0].strip()