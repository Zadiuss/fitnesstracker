FROM nginx:alpine
COPY index.html   /usr/share/nginx/html/index.html
COPY manifest.json /usr/share/nginx/html/manifest.json
COPY sw.js        /usr/share/nginx/html/sw.js
COPY icon-192.svg /usr/share/nginx/html/icon-192.svg
COPY icon-512.svg /usr/share/nginx/html/icon-512.svg
EXPOSE 80
