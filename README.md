# Control Interno

Sistema web de control interno.

| Carpeta | Contenido |
|---|---|
| `backend/` | API con Node.js, Express y MySQL |
| `frontend/` | React con Vite |

## Puesta en marcha

```bash
cd backend
cp .env.example .env     # completar los valores
npm install
npm run dev

cd ../frontend
npm install
npm run dev
```

## Verificación en dos pasos (2FA)

Disponible para el rol **Super Admin**; es opcional. Usa TOTP (RFC 6238: SHA-1, 6 dígitos, 30 segundos,
un intervalo de tolerancia) y funciona con Google Authenticator, Microsoft Authenticator y Authy.

### Instalación (en este orden)

1. Ejecutar `backend/migrate_2fa.sql` en la base de datos, **antes** de desplegar el código.
2. Definir la variable `TOTP_ENC_KEY` en el backend (mínimo 32 caracteres, distinta de `JWT_SECRET`).
3. Desplegar backend y frontend.

### Uso

- **Activar:** menú del usuario → *Verificación en dos pasos*. Pide la contraseña, muestra el código QR,
  confirma un código y entrega 8 códigos de respaldo una sola vez. Cierra las demás sesiones.
- **Ingresar:** usuario y contraseña, y luego un código de la aplicación o de respaldo (hay 5 minutos).
- **Desactivar:** pide la contraseña y un código.

### Seguridad

- Secreto cifrado con AES-256-GCM; códigos de respaldo guardados solo como HMAC-SHA256.
- Ningún código se acepta dos veces.
- Tres intentos fallidos bloquean la cuenta 15 minutos. Con 2FA, la contraseña correcta no reinicia el contador.
- Límites por cada 15 minutos: login 50 por IP, segundo paso 30 por IP, gestión 20 por usuario.
- La auditoría registra activación, desactivación, restablecimiento, ingresos y códigos incorrectos.

Si un usuario con 2FA activo deja de ser Super Admin, se le seguirá pidiendo el código y no podrá
desactivarlo: use el script de recuperación.

### Recuperación (perdió el teléfono y los códigos de respaldo)

Solo desde el servidor, en la carpeta `backend`, con las variables de la base de datos disponibles:

```bash
npm run 2fa:restablecer -- usuario              # muestra qué hará y en qué base
npm run 2fa:restablecer -- usuario --confirmar  # lo ejecuta
```

Quita el 2FA, cierra las sesiones del usuario, quita el bloqueo y lo registra en auditoría.

En Railway se puede ejecutar dentro del servicio del backend con `railway ssh`.

## Pruebas

Necesitan un servidor MySQL **local**: crean una base temporal y la eliminan al terminar.
No usan la base de `backend/.env` y rechazan servidores remotos.

```bash
cd backend
TEST_DB_PORT=3306 TEST_DB_USER=root TEST_DB_PASSWORD=su_clave npm test
```

En PowerShell:

```powershell
$env:TEST_DB_PORT = "3306"; $env:TEST_DB_USER = "root"; $env:TEST_DB_PASSWORD = "su_clave"; npm test
```
