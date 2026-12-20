FROM python:3.12-slim
WORKDIR /app
COPY server.py .
ENV DB_PATH=/data/stats.db
RUN mkdir -p /data
CMD ["python", "server.py"]
