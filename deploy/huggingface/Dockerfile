# VoxBench voice service — Hugging Face Spaces (Docker SDK, free CPU).
# Place this file at the ROOT of the Space repository together with the voice
# service files (pyproject.toml, README.md, src/) — i.e. the contents of
# services/voice-py in the VoxBench monorepo. See docs/DEPLOY.md.
# HF Spaces expect the app to listen on port 7860; the service reads VOICE_PORT.
# Offline mock by default: with GROQ_API_KEY unset the deterministic
# MOCK_*_LATENCY_MS pipeline runs and no credentials are needed.
FROM python:3.13-slim-bookworm AS runtime
WORKDIR /app
COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-cache-dir . && useradd --create-home --uid 10001 voxbench
USER voxbench
ENV VOICE_HOST=0.0.0.0 VOICE_PORT=7860
EXPOSE 7860
CMD ["python", "-m", "uvicorn", "voice_py.main:app", "--host", "0.0.0.0", "--port", "7860"]