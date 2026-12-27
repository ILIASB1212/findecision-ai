FROM node:24-bookworm-slim AS frontend
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit
COPY . .
ARG VITE_TENSORPASS_SITE_KEY
RUN npm run build

FROM nginx:alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /app/dist /usr/share/nginx/html

FROM python:3.12-slim AS api
WORKDIR /app
COPY requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock
COPY server ./server
USER 65534
CMD ["python","-m","uvicorn","server.main:app","--host","0.0.0.0","--no-access-log"]
