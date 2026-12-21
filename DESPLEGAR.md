# Subir talkia a un VPS con Nginx

Guía para Ubuntu o Debian. Al final, talkia queda en `https://talkia.tu-dominio.com`
con HTTPS gratis (Let's Encrypt). El HTTPS es obligatorio: sin él, el navegador no deja
usar el micrófono y OpenRouter no acepta el botón "Conectar".

```
Visitante ──HTTPS──▶ Nginx ─┬─ /       → web/dist (la página compilada)
                            └─ /api/…  → Node en 127.0.0.1:3001 (servicio talkia)
```

En los comandos, cambia `talkia.tu-dominio.com` por tu dominio y `TU-USUARIO` por tu
usuario de GitHub.

## 0. El dominio

En el panel donde compraste el dominio, crea un registro **A** para `talkia` que apunte
a la IP del VPS. Puede tardar unos minutos. Para comprobarlo desde tu computadora:

```bash
ping talkia.tu-dominio.com     # debe responder la IP del VPS
```

## 1. Node 22

```bash
node --version                 # si dice v22 o más, salta este paso
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs git
```

## 2. Descargar y compilar

talkia corre con su propio usuario, sin permisos para tocar el resto del servidor.

```bash
sudo useradd --system --home /opt/talkia --shell /usr/sbin/nologin talkia
sudo git clone https://github.com/TU-USUARIO/talkia.git /opt/talkia
sudo chown -R talkia:talkia /opt/talkia
cd /opt/talkia
sudo -u talkia npm ci
sudo -u talkia npm run build -w web
```

## 3. El `.env`

```bash
sudo -u talkia cp .env.example .env
sudo -u talkia nano .env
sudo chmod 600 .env            # solo el usuario talkia puede leerlo
```

En el `.env` del VPS:

- **Deja vacías las keys** (`OPENROUTER_API_KEY=` y `DEEPSEEK_API_KEY=`). Así cada visitante
  conecta su propia cuenta de OpenRouter. Si pones la tuya, todos los visitantes gastan
  tus mensajes.
- Pon `ORIGEN_WEB=https://talkia.tu-dominio.com`.
- Si el puerto 3001 ya está ocupado, pon otro en `PUERTO=` y cámbialo también en el
  archivo de Nginx (paso 5).

## 4. El servicio (Node siempre prendido)

```bash
sudo cp despliegue/talkia.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now talkia
systemctl status talkia        # debe decir "active (running)"
curl localhost:3001/api/config # debe responder {"proveedor":"openrouter",...}
```

Para ver el registro (turnos, errores): `journalctl -u talkia -f`.

## 5. Nginx

```bash
sudo cp despliegue/nginx-talkia.conf /etc/nginx/sites-available/talkia
sudo sed -i 's/talkia.ejemplo.com/talkia.tu-dominio.com/' /etc/nginx/sites-available/talkia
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
cd /opt/talkia
sudo -u talkia git pull
sudo -u talkia npm ci
sudo -u talkia npm run build -w web
sudo systemctl restart talkia
```

## Si algo falla

| Síntoma | Dónde mirar |
|---|---|
| La página no abre | `sudo nginx -t` y `sudo tail /var/log/nginx/error.log` |
| "No se pudo conectar con el servidor" | `systemctl status talkia` y `journalctl -u talkia -n 50` |
| 502 Bad Gateway | El servicio está apagado o en otro puerto que el de Nginx |
| El micrófono no se activa | La dirección debe empezar con `https://` |
| La voz no suena | El tipo `application/wasm` (nota del paso 5) |
