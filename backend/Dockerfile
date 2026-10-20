FROM node:24-alpine
WORKDIR /workspace
COPY backend/package*.json ./backend/
RUN npm ci --prefix backend
COPY backend ./backend
COPY frontend/public ./frontend/public
COPY datasets ./datasets
RUN mkdir -p runtime/backend && chown -R node:node runtime
USER node
ENV BACKEND_HOST=0.0.0.0 BACKEND_PORT=8788
EXPOSE 8788
CMD ["npm", "--prefix", "backend", "start"]
