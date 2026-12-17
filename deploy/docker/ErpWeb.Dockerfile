# syntax=docker/dockerfile:1
FROM node:22-alpine AS build
WORKDIR /workspace/frontend/erp-web
COPY frontend/erp-web/package.json frontend/erp-web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/erp-web/ ./
ARG VITE_STUDIO_URL=http://localhost:5174/
ENV VITE_STUDIO_URL=${VITE_STUDIO_URL}
ARG VITE_SERVICE_UNIT_TARIFFS_ENABLED=false
RUN VITE_SERVICE_UNIT_TARIFFS_ENABLED="$VITE_SERVICE_UNIT_TARIFFS_ENABLED" npm run build

FROM nginx:1.30-alpine3.24-slim
ARG OCI_IMAGE_REVISION=unknown
ARG OCI_IMAGE_VERSION=unknown
# nginx stays the nginx.org build from the base image: Alpine's package of the same name
# ships a different nginx.conf that rejects our conf.d/default.conf and the container restart-loops.
RUN apk upgrade --no-cache --ignore nginx && grep -q 'include /etc/nginx/conf.d/' /etc/nginx/nginx.conf && ! grep -q http.d /etc/nginx/nginx.conf
COPY deploy/docker/erp-web.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /workspace/frontend/erp-web/dist /usr/share/nginx/html
LABEL org.opencontainers.image.source="https://github.com/fkokay/Nexora" \
      org.opencontainers.image.revision="${OCI_IMAGE_REVISION}" \
      org.opencontainers.image.version="${OCI_IMAGE_VERSION}"
EXPOSE 80
