"use client";

import { ChangeEvent, useEffect, useMemo, useState } from "react";

type StemType = "vocals" | "drums" | "bass" | "other";

type UploadedFile = {
  file: File;
  previewUrl: string;
};

type Stem = {
  label: StemType;
  url: string;
};

const STEM_LABELS: Record<StemType, string> = {
  vocals: "Vocals",
  drums: "Drums",
  bass: "Bass",
  other: "Other",
};

const releaseObjectUrl = (maybeUrl?: string) => {
  if (maybeUrl?.startsWith("blob:")) {
    URL.revokeObjectURL(maybeUrl);
  }
};

export default function Home() {
  const [upload, setUpload] = useState<UploadedFile | null>(null);
  const [stems, setStems] = useState<Stem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [trackName, setTrackName] = useState<string | null>(null);

  const canDisplayStems = useMemo(() => stems.length > 0, [stems]);

  useEffect(() => {
    return () => {
      if (upload) {
        releaseObjectUrl(upload.previewUrl);
      }
    };
  }, [upload]);

  const handleFileSelect = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const previewUrl = URL.createObjectURL(file);
    if (upload) {
      releaseObjectUrl(upload.previewUrl);
    }

    setUpload({ file, previewUrl });
    setError(null);
    setStems([]);
    setTrackName(null);
  };

  const handleReset = () => {
    if (upload) {
      releaseObjectUrl(upload.previewUrl);
    }

    setUpload(null);
    setStems([]);
    setError(null);
    setIsLoading(false);
    setTrackName(null);
  };

  const handleSubmit = async () => {
    if (!upload) return;
    setIsLoading(true);
    setError(null);

    const formData = new FormData();
    formData.append("file", upload.file);

    try {
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://127.0.0.1:8000"}/separate`,
        {
          method: "POST",
          body: formData,
        },
      );

      if (!response.ok) {
        throw new Error("Failed to process audio");
      }

      const result: { track: string; stems: Record<StemType, string> } =
        await response.json();

      const fetchedStems = Object.entries(result.stems ?? {})
        .filter(
          (entry): entry is [StemType, string] =>
            entry[0] in STEM_LABELS && typeof entry[1] === "string",
        )
        .map(([label, url]) => ({
          label,
          url,
        }));

      setStems(fetchedStems);
      setTrackName(result.track ?? null);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Something went wrong. Please try again.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 rounded-3xl border border-slate-800 bg-slate-900/60 p-8 shadow-xl backdrop-blur">
        <header className="flex flex-col gap-3">
          <span className="text-sm uppercase tracking-[0.3em] text-slate-400">
            StemForge
          </span>
          <h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Upload a track, get the stems.
          </h1>
          <p className="max-w-2xl text-base text-slate-400">
            Drop in an audio file to isolate vocals, drums, bass, and the remaining
            accompaniment. Review each stem directly in the browser once the separation
            finishes.
          </p>
        </header>

        <section className="grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-start">
          <div className="flex flex-col gap-6">
            <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-slate-700 bg-slate-900/80 p-10 text-center">
              <div className="flex flex-col gap-2">
                <p className="text-lg font-medium text-white">
                  Choose an audio file to separate
                </p>
                <p className="text-sm text-slate-400">
                  Supported formats typically include MP3, WAV, and FLAC.
                </p>
              </div>

              <label className="relative inline-flex cursor-pointer items-center justify-center rounded-full bg-slate-100 px-6 py-2 text-sm font-semibold text-slate-900 transition hover:bg-white">
                <input
                  type="file"
                  accept="audio/*"
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  onChange={handleFileSelect}
                />
                Select file
              </label>

              {upload && (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/90 p-4 text-sm text-slate-300">
                  <span className="font-medium text-white">{upload.file.name}</span>
                  <audio
                    controls
                    src={upload.previewUrl}
                    className="w-full max-w-sm"
                    preload="metadata"
                  />
                  <button
                    type="button"
                    onClick={handleReset}
                    className="text-xs font-semibold uppercase tracking-wide text-rose-300 transition hover:text-rose-200"
                  >
                    Remove file
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!upload || isLoading}
              onClick={handleSubmit}
              className="inline-flex items-center justify-center rounded-full bg-emerald-500 px-6 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-emerald-500/50"
            >
              {isLoading ? "Processing…" : "Separate audio"}
            </button>

            {error && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                {error}
              </p>
            )}
          </div>

          <aside className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
            <h2 className="text-lg font-semibold text-white">Separated stems</h2>
            {trackName && (
              <p className="text-xs uppercase tracking-[0.3em] text-slate-500">
                {trackName}
              </p>
            )}
            {!canDisplayStems && (
              <p className="text-sm text-slate-400">
                Once processing completes, each isolated stem will be available here with
                playback controls.
              </p>
            )}

            <div className="flex flex-col gap-4">
              {stems.map((stem) => (
                <div
                  key={stem.label}
                  className="rounded-xl border border-slate-800 bg-slate-900/90 p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold uppercase tracking-wide text-slate-200">
                      {STEM_LABELS[stem.label]}
                    </span>
                    <span className="text-xs text-slate-500">{stem.label}</span>
                  </div>
                  <audio
                    controls
                    src={stem.url}
                    className="mt-3 w-full"
                    preload="metadata"
                  />
                  <a
                    href={stem.url}
                    download
                    className="mt-3 inline-flex items-center justify-center rounded-full border border-slate-700 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:border-slate-500 hover:text-white"
                  >
                    Download
                  </a>
                </div>
              ))}
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}
