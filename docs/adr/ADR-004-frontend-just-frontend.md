# ADR-004: componente `frontend/` y receta `just frontend` en la raíz

- **Estado:** aceptada (preparación, 07/12/2026). Componente preexistente del kit: se declara en el README.
- **Contexto:**
  - Las reglas del hackathon (alwaystrue.io/terms-hackathon, actualizadas el 5/12) exigen un frontend que corra contra preprod con **un solo comando documentado** (su ejemplo: `just frontend`), con `.env.example` y una clave de proveedor (Blockfrost o Koios) **provista por quien lo corre**.
  - cardano-init 0.6.0 no genera frontend.
  - Su `AGENTS.md` dice: "`dev` is optional and per-component and is **never** aggregated at the top level" y "Don't add a top-level `dev` target".
- **Alternativas:**
  - (a) Documentar `just -f frontend/Justfile dev`. Respeta el `AGENTS.md` al pie de la letra, pero no es el comando que pide el reglamento.
  - (b) Agregar en la raíz una receta `frontend` que delega en `frontend/Justfile dev`.
  - (c) Un `dev` de nivel superior que levante todo.
- **Decisión: (b).**
  - El reglamento manda sobre la plantilla.
  - No es un `dev` agregado: no se llama `dev`, no compone otros componentes y es la única receta de larga duración en la raíz.
  - `build` y `test` del frontend **sí** se suman a los agregados (terminan y componen, como pide la regla de oro 4).
- **Cómo respeta las reglas de oro:**
  1. Lee `../blueprint/plutus.json` (regla 1).
  2. Si el blueprint falta, muestra un aviso en lugar de romperse (regla 2).
  3. No escribe el `.env` de la raíz: usa su propio `frontend/.env.local`, que es la clave del usuario y no una conexión entre componentes (regla 3).
  4. Es independiente: su `Justfile` expone `build`, `test`, `clean` y `dev` (regla 4).
  5. No importa código de otros componentes (regla 5). Si en el desafío conviene usar la librería del off-chain, que el propio `index.ts` de la plantilla declara "importable from a frontend", se registra en un ADR propio.
- **Seguridad (R14):** el proyecto no trae ninguna clave. Quien corre el frontend la pone en `frontend/.env.local` (ignorado por git) o la escribe en la página, que la guarda solo en `sessionStorage`. Si el frontend se aloja (opcional en el formulario de entrega), funciona igual sin exponer una clave nuestra.
- **Revisar si:** el reglamento o cardano-init cambian la convención (por ejemplo, si una versión nueva genera frontend).
