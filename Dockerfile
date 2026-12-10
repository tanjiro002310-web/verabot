FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json .
COPY src src
RUN npm run build && npm prune --omit=dev
USER node
EXPOSE 8080
CMD ["npm","start"]
