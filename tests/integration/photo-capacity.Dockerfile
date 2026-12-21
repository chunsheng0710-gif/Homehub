FROM node:22-bookworm-slim AS node
FROM python:3.12-slim-bookworm
COPY --from=node /usr/local/bin/node /usr/local/bin/node
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 libatomic1 && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir --only-binary=:all: Pillow==13.0.0 pillow-heif==1.9.0
WORKDIR /app
COPY scripts/photo-heic-decode.py scripts/photo-decode.py ./
USER 65534:65534
