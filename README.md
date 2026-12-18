# Viaje Rápido

Aplicación web personal mobile-first (**PWA**) para consultas rápidas durante viajes internacionales, construida sin frameworks ni backends con HTML, CSS y JavaScript puro.

## Funcionalidades

1. **Divisas (en tiempo real + offline):**
   - Conversión bidireccional entre **USD**, **EUR**, **ARS** (con selector rápido **MEP / Blue / Oficial**) y **COP**.
   - Fuentes gratuitas sin API key: `open.er-api.com` (fallback `currency-api` en jsDelivr) y `dolarapi.com` (fallback `bluelytics.com.ar`).
   - Estrategia *Stale-While-Revalidate* con persistencia en `localStorage` y aviso automático si la última tasa supera las 24 h.
2. **Emergencias:**
   - Ficha médica crítica, póliza de seguro con copiado en un toque y botones directos `tel:` para emergencias locales, aseguradora y contactos.
   - Una vez importada tu bóveda en el dispositivo, la ficha de Emergencias queda accesible sin pedir clave para atención inmediata.
3. **Mis datos:**
   - Categorías plegables para copiar en un toque documentos, teléfonos, identificaciones fiscales y direcciones.
   - Valores ocultos por defecto (`••••`) al desbloquear y copiado al portapapeles incluso mientras están enmascarados.
   - Editor integrado para actualizar Emergencias o Mis datos desde el navegador y exportar un respaldo cifrado `.enc`.

## Privacidad y seguridad

- Este repositorio público **no contiene ningún dato personal real**.
- Toda la información sensible se cifra localmente en el navegador mediante **Web Crypto API** (`PBKDF2-SHA256` con 250.000 iteraciones y `AES-256-GCM`) en archivos `.enc`.
- En el dispositivo, **Mis datos** se almacena únicamente cifrado y se descifra solo en memoria al ingresar tu clave o PIN, con bloqueo manual y auto-bloqueo tras 5 minutos de inactividad.

## Despliegue en GitHub Pages

1. Sube la rama `main` al repositorio en GitHub.
2. En el repositorio, ve a **Settings → Pages**.
3. En **Build and deployment**, selecciona **Deploy from a branch**, rama **`main`** y carpeta **`/ (root)`**.
4. Abre la URL HTTPS publicada desde tu móvil e instala la app con **Añadir a pantalla de inicio** (iOS Safari / Android Chrome).

## Flujo recomendado de carga inicial

1. Abre la app instalada en tu navegador por HTTPS.
2. En **Mis datos**, toca **Importar archivo (.enc o .json)** y selecciona tu borrador JSON privado (o crea una bóveda nueva).
3. Define tu clave o PIN para cifrarla en el dispositivo, completa los campos pendientes de **Emergencias** en el editor integrado y descarga tu respaldo **`.enc`**.
4. Guarda el `.enc` en tu nube privada y elimina cualquier borrador JSON sin cifrar.
