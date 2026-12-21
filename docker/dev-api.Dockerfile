# Dev image of the API (M3.5): Go plus ffmpeg for the media pipeline.
# Production builds its own image later (Infra).
FROM golang:1.26
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg \
 && rm -rf /var/lib/apt/lists/*
