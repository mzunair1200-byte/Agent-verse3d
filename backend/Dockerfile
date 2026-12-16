# The backend as a container, for any host that runs Docker images.
# Build and run from backend/:
#   docker build -t agentverse-api .
#   docker run -p 8000:8000 --env-file .env -v agentverse:/data -e AV_DATABASE_URL=sqlite:////data/agentverse.db agentverse-api
FROM python:3.13-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app ./app

ENV PYTHONUNBUFFERED=1
# The host's proxy sits in front of us: believe the visitor address it passes on (used by the limits).
ENV FORWARDED_ALLOW_IPS=*

# One worker on purpose: limits and running tasks live in this process's memory.
# The pings keep quiet WebSockets open while an agent waits for Groq.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --ws-ping-interval 20 --ws-ping-timeout 20"]
