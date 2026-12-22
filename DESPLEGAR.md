# Subir talkia a un VPS con Nginx

Guía para Ubuntu o Debian. Al final, talkia queda en `https://talkia.tu-dominio.com`
con HTTPS gratis (Let's Encrypt). El HTTPS es obligatorio: sin él, el navegador no deja
usar el micrófono y OpenRouter no acepta el botón "Conectar".

```
Visitante ──HTTPS──▶ Nginx ─┬─ /       → web/dist (la página compilada)
                            └─ /api/…  → Node en 127.0.0.1:3001 (pm2)
```

En los comandos, cambia `talkia.tu-dominio.com` por tu dominio. Se usa
[pm2](https://pm2.keymetrics.io) para dejar Node siempre prendido.

## 0. El dominio

En el panel donde compraste el dominio, crea un registro **A** para `talkia` que apunte
a la IP del VPS. Puede tardar unos minutos. Para comprobarlo desde tu computadora:

```bash
ping talkia.tu-dominio.com     # debe responder la IP del VPS
```

## 1. Node 20 o más

```bash
node --version                 # si dice v20 o más, salta este paso
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git
```

## 2. Descargar y compilar

En `/var/www`, para que Nginx pueda leer la página compilada. La carpeta queda a nombre
de tu usuario, el mismo que usa pm2.

```bash
sudo mkdir -p /var/www/talkia
sudo chown $USER:$USER /var/www/talkia
git clone https://github.com/incusolutions/talkia.git /var/www/talkia
cd /var/www/talkia
npm ci
npm run build -w web
```

## 3. El `.env`

```bash
cp .env.example .env
nano .env
chmod 600 .env                 # solo tu usuario puede leerlo
```

En el `.env` del VPS:

- **Deja vacías las keys** (`OPENROUTER_API_KEY=` y `DEEPSEEK_API_KEY=`). Así cada visitante
  conecta su propia cuenta de OpenRouter. Si pones la tuya, todos los visitantes gastan
  tus mensajes.
- Pon `ORIGEN_WEB=https://talkia.tu-dominio.com`.
- Si el puerto 3001 ya está ocupado (`sudo ss -ltnp | grep 3001`), pon otro en `PUERTO=`
  y cámbialo también en el archivo de Nginx (paso 5).

## 4. Node siempre prendido, con pm2

```bash
NODE_ENV=production pm2 start server-simple/src/index.js --name talkia
pm2 save                       # que vuelva a arrancar si se reinicia el VPS
curl localhost:3001/api/config # debe responder {"proveedor":"openrouter",...}
```

Si pm2 todavía no arranca solo al reiniciar el VPS, `pm2 startup` te da el comando
para activarlo. Para ver el registro (turnos, errores): `pm2 logs talkia`.

## 5. Nginx

Crea el sitio con `sudo nano /etc/nginx/sites-available/talkia` y pega esto, con tu
dominio en `server_name`:

```nginx
server {
    listen 80;
    server_name talkia.tu-dominio.com;

    # La página ya compilada (npm run build -w web).
    root /var/www/talkia/web/dist;
    index index.html;

    # Archivos con huella en el nombre: no cambian nunca, se guardan un año.
    location /assets/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
        try_files $uri =404;
    }

    # La API va al servidor Node, que solo escucha en esta máquina.
    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;  # la IP real, para el límite por persona
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;                        # crear una situación con IA gratis tarda hasta ~1 min
        client_max_body_size 64k;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Luego actívalo:

```bash
sudo ln -s /etc/nginx/sites-available/talkia /etc/nginx/sites-enabled/
grep wasm /etc/nginx/mime.types   # si no sale nada, ver la nota de abajo
sudo nginx -t                  # revisa que no haya errores antes de recargar
sudo systemctl reload nginx
```

Esto agrega un sitio nuevo sin tocar los que ya tienes.

Nota: si `grep wasm` no muestra nada (Nginx viejo), agrega esta línea dentro del bloque
`types { … }` de `/etc/nginx/mime.types`: `application/wasm wasm;`. Sin ella, la voz no
carga.

## 6. HTTPS

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d talkia.tu-dominio.com
```

Certbot pide un correo, saca el certificado, lo agrega al archivo de Nginx y lo renueva
solo cada tres meses.

Abre `https://talkia.tu-dominio.com`: debe aparecer el botón **Conectar con OpenRouter**.

## Actualizar a una versión nueva

```bash
cd /var/www/talkia
git pull
npm ci
npm run build -w web
pm2 restart talkia
```

## Si algo falla

| Síntoma | Dónde mirar |
|---|---|
| La página no abre | `sudo nginx -t` y `sudo tail /var/log/nginx/error.log` |
| "No se pudo conectar con el servidor" | `pm2 status` y `pm2 logs talkia --lines 50` |
| 502 Bad Gateway | talkia está apagado en pm2 o en otro puerto que el de Nginx |
| El micrófono no se activa | La dirección debe empezar con `https://` |
| La voz no suena | El tipo `application/wasm` (nota del paso 5) |
