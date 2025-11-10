import re
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Dict

from fastapi import BackgroundTasks, FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

STEMS_ROOT = Path("separated/htdemucs")
UPLOADS_ROOT = Path("uploads")
STEM_NAMES = ("vocals", "drums", "bass", "other")

UPLOADS_ROOT.mkdir(parents=True, exist_ok=True)
STEMS_ROOT.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="StemForge API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount(
    "/static",
    StaticFiles(directory=STEMS_ROOT.parent if STEMS_ROOT.parent.exists() else "separated"),
    name="static",
)


@app.get("/")
async def read_root():
    return {"msg": "StemForge API running"}


class SeparationResponse(BaseModel):
    track: str
    stems: Dict[str, str]


@app.post("/separate", response_model=SeparationResponse)
async def separate_audio(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
) -> SeparationResponse:
    """
    Accept an uploaded audio file, run Demucs separation, and return URLs for each stem.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="A file name is required.")

    safe_filename = f"{uuid.uuid4().hex}_{file.filename}"
    saved_path = UPLOADS_ROOT / safe_filename
    saved_path.write_bytes(await file.read())

    background_tasks.add_task(saved_path.unlink, missing_ok=True)

    existing_dirs = {
        directory.name for directory in STEMS_ROOT.iterdir() if directory.is_dir()
    }

    try:
        subprocess.run(
            [
                sys.executable,
                "-m",
                "demucs",
                "--out",
                str(STEMS_ROOT.parent),
                "--name",
                "htdemucs",
                "--jobs",
                "1",
                str(saved_path),
            ],
            check=True,
        )
    except subprocess.CalledProcessError as exc:
        stderr = exc.stderr.decode() if exc.stderr else "Demucs error"
        raise HTTPException(
            status_code=500, detail=f"Demucs failed to separate audio: {stderr.strip()}"
        ) from exc

    candidate_dirs = [
        directory
        for directory in STEMS_ROOT.iterdir()
        if directory.is_dir() and directory.name not in existing_dirs
    ]

    if not candidate_dirs:
        raise HTTPException(
            status_code=500,
            detail="Separation completed but no stems were produced.",
        )

    target_stem_dir = max(candidate_dirs, key=lambda d: d.stat().st_mtime)
    original_track_name = _sanitize_track_name(Path(file.filename).stem)
    unique_dir_name = _ensure_unique_directory_name(original_track_name)

    if target_stem_dir.name != unique_dir_name:
        target_stem_dir = target_stem_dir.rename(STEMS_ROOT / unique_dir_name)

    base_url = request.base_url._url.rstrip("/")
    stems = {}
    for stem in STEM_NAMES:
        stem_file = target_stem_dir / f"{stem}.wav"
        if stem_file.exists():
            stems[stem] = f"{base_url}/stems/{target_stem_dir.name}/{stem}"

    if not stems:
        raise HTTPException(
            status_code=500,
            detail="Separated stems are missing on the server. Please contact support.",
        )

    return SeparationResponse(track=target_stem_dir.name, stems=stems)


@app.get("/stems/{track}/{stem_name}")
async def get_stem(track: str, stem_name: str):
    if stem_name not in STEM_NAMES:
        raise HTTPException(status_code=404, detail="Stem not found")

    stem_path = STEMS_ROOT / track / f"{stem_name}.wav"
    if not stem_path.exists():
        raise HTTPException(status_code=404, detail="Stem file missing")

    download_name = f"{track} - {stem_name}.wav"
    return FileResponse(stem_path, filename=download_name)


def _sanitize_track_name(name: str) -> str:
    cleaned = re.sub(r"[^\w\s\-\.\(\)\[\]&]+", "", name).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned or "track"


def _ensure_unique_directory_name(base_name: str) -> str:
    candidate = base_name
    counter = 1
    while (STEMS_ROOT / candidate).exists():
        candidate = f"{base_name} ({counter})"
        counter += 1
    return candidate