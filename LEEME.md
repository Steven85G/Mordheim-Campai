# Web de la campaña de Mordheim: puesta en marcha

Hay que hacerlo una sola vez (unos 15 minutos). Después los jugadores lo gestionan todo desde la web.

Antes de empezar puedes abrir `index.html` con un servidor local para verla en **modo demo** (datos de ejemplo, no se guarda nada). Desde esta carpeta: `python -m http.server`, y luego abre http://localhost:8000. Si lo abres con doble clic no funciona, porque el navegador bloquea los módulos JS.

## 1. Crear el proyecto de Firebase
1. Entra en https://console.firebase.google.com con tu cuenta de Google.
2. **Crear un proyecto** → ponle un nombre (p. ej. `mordheim-campana`) → desactiva Google Analytics → Crear.
3. El proyecto queda en el plan gratuito **Spark**. No pide tarjeta y no puede generar cobros.

## 2. Base de datos (Firestore)
1. Menú izquierdo: **Compilación → Firestore Database → Crear base de datos**.
2. Ubicación: `europe-southwest1 (Madrid)` o `eur3`. **No se puede cambiar después.**
3. Elige **modo producción**.
4. Abre la pestaña **Reglas**, borra lo que haya, pega el contenido completo de `firestore.rules` y pulsa **Publicar**.

## 3. Inicio de sesión con Google
1. **Compilación → Authentication → Comenzar**.
2. En "Proveedores de acceso", elige **Google** → Habilitar → elige tu correo de asistencia → Guardar.

## 4. Conectar la web con Firebase
1. Pulsa el engranaje ⚙ (arriba a la izquierda) → **Configuración del proyecto**.
2. En "Tus apps", pulsa el icono **</>** (Web) → ponle un nombre → **no** marques Firebase Hosting → Registrar.
3. Te mostrará un bloque `const firebaseConfig = { ... }`. Copia esos valores en `js/config.js`.
   Ahí también puedes cambiar el nombre de la campaña (`NOMBRE_CAMPANA`).

> Los valores de `firebaseConfig` no son secretos: están pensados para ir en la web. La seguridad la dan las reglas del paso 2.

## 5. Publicar la web en GitHub Pages
1. Crea un repositorio nuevo en GitHub (p. ej. `mordheim`). Puede ser público.
2. Sube **todo el contenido de esta carpeta**, manteniendo las subcarpetas `css`, `js` y `vendor`.
3. En el repositorio: **Settings → Pages → Source: Deploy from a branch → Branch: `main` / `(root)`** → Save.
4. En un minuto o dos la web estará en `https://TU-USUARIO.github.io/mordheim/`.

## 6. Autorizar el dominio (si te lo saltas, el login no funciona)
**Authentication → Configuración → Dominios autorizados → Añadir dominio** → `TU-USUARIO.github.io`.

## 7. Hacerte administrador
1. Entra en la web y pulsa **Entrar con Google**.
2. En Firebase: **Firestore Database → Datos → colección `users`**. El ID del documento con tu nombre es tu UID: cópialo.
3. Pulsa **+ Iniciar colección** → ID de la colección: `admins` → ID del documento: **tu UID** → añade un campo cualquiera (p. ej. `rol` = `admin`) → Guardar.
4. Recarga la web: junto a tu nombre aparecerá "admin". Puedes editar y borrar cualquier cosa para corregir errores.

Para nombrar más administradores, repite el paso 3 con su UID.

## 8. Compartir
Pasa el enlace a los jugadores. Cada uno:
1. Entra con Google (puede cambiar su nombre visible pulsando sobre él, arriba a la derecha).
2. Crea su banda o sus bandas en **Bandas → + Nueva banda**.
3. Tras cada partida, cualquiera la registra en **Partidas → + Registrar partida** (bandas, escenario y ganador). Se suman solos 1 punto por jugar y 5 por ganar.
4. Cada jugador abre la ficha de su banda y anota los héroes y secuaces/espadas enemigos que dejó fuera de combate. Se suman solos 3 y 1 puntos.

Se puede consultar todo sin iniciar sesión.

## Quién puede hacer qué
| Acción | Quién |
|---|---|
| Ver clasificación, estadísticas, partidas, bandas e historial | Cualquiera, sin cuenta |
| Crear una banda | Cualquier jugador con sesión iniciada |
| Editar o borrar una banda y anotar sus bajas | Su dueño o un administrador |
| Registrar una partida | Cualquier jugador con sesión iniciada |
| Editar o borrar una partida | Quien la registró, sus participantes o un administrador |
| Ver el historial de cambios | Cualquiera (no se puede modificar) |

Una banda que ya ha jugado partidas no se puede borrar. Márcala como **retirada** y conservará sus puntos.

## Cambiar la puntuación
En `js/app.js`, al principio:
```js
const PTS = { jugar: 1, victoria: 5, heroe: 3, secuaz: 1 };
```
La clasificación se recalcula sola con los valores nuevos, incluidas las partidas antiguas.

## Límites del plan gratuito
50.000 lecturas y 20.000 escrituras al día, y 1 GiB de datos. Una campaña de un grupo de amigos queda muy lejos de esos límites. Si alguna vez se superaran, la base de datos dejaría de responder hasta que se renovara la cuota, sin ningún cobro.
