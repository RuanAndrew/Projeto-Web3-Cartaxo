FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=/backend
ARG VITE_PROFISSIONAIS_API_URL=/backend
ARG VITE_ENABLE_ORIENTA_CHAT=false
ARG VITE_ORIENTA_API_URL=/orienta

ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_PROFISSIONAIS_API_URL=${VITE_PROFISSIONAIS_API_URL}
ENV VITE_ENABLE_ORIENTA_CHAT=${VITE_ENABLE_ORIENTA_CHAT}
ENV VITE_ORIENTA_API_URL=${VITE_ORIENTA_API_URL}

RUN npm run build

FROM nginx:alpine AS production

COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]