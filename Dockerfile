FROM python:3.12-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1
ENV OPENBLAS_NUM_THREADS=1

COPY requirements.txt .

RUN pip install --no-cache-dir -r requirements.txt

COPY config.py .
COPY database.py .
COPY sources.py .
COPY ai.py .
COPY search.py .
COPY catalog.py .
COPY server.py .
COPY kinomind.js .

RUN mkdir -p /app/data

EXPOSE 8090

CMD ["python", "server.py"]
