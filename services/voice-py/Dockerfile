# VoxBench voice service (FastAPI / uvicorn) — production image.
# The deterministic offline mock needs no model weights or API keys; live
# Groq/Edge stages stay opt-in via GROQ_API_KEY at runtime.
FROM python:3.13-slim-bookworm AS runtime
WORKDIR /app
COPY pyproject.toml README.md ./
COPY src ./src
RUN pip install --no-cache-dir . && useradd --create-home --uid 10001 voxbench
USER voxbench
# The service reads VOICE_PORT (default 8000); hosts that inject PORT need it
# mapped — HF Spaces does this by expecting the app on 7860 (see DEPLOY.md).
ENV VOICE_HOST=0.0.0.0 VOICE_PORT=8000
EXPOSE 8000
# Shell form so an injected PORT is honored; falls back to 8000 when unset
# (Render injects PORT, pinned to 8000 in render.yaml; HF Spaces uses 7860).
CMD ["sh", "-c", "exec python -m uvicorn voice_py.main:app --host 0.0.0.0 --port \"${PORT:-8000}\""]