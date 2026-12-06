# compa-registro

Notario de **Compa Brújula**: cada hora, un workflow registra las señales de las velas cerradas, con parámetros congelados, en archivos que solo se agregan y van encadenados por hash. La app solo los lee.

## Archivos
- `engine.js`: motor único, idéntico al de la app V19. Su hash va en cada fila.
- `strategy.json`: parámetros congelados, pares, marcos y tolerancia de atraso.
- `registry.mjs`: comandos `log`, `resolve`, `stats`, `verify` y `anchor-notes`.
- `registry/`: `signals.ndjson`, `outcomes.ndjson` y `stats.json` (los crea el bot).
- `.github/workflows/registro.yml`: registro cada hora (minuto 7) y ancla semanal. `test.yml`: pruebas en cada PR.

## Puesta en marcha
1. Crea el repo `compa-registro` (público: Actions gratis y más transparencia).
2. Sube los archivos con sus rutas. En la web: Add file → Create new file, y escribe la ruta completa en el nombre (por ejemplo `.github/workflows/registro.yml`).
3. Settings → Actions → General → Workflow permissions → *Read and write*.
4. En Settings del repo, sección Releases, activa la inmutabilidad de releases.
5. Settings → Rules → Rulesets, rama `main`: bloquea force-push y borrado. No exijas PR: el bot escribe directo.
6. Actions → registro → Run workflow. Desde ahí corre solo.

## Reglas del registro
- Una fila por vela cerrada, par y marco, incluso sin señal (`sig: 0`). Así los huecos se ven.
- `late: true` significa registrada tarde (tolerancia en `strategy.json`). No cuenta para el récord en vivo.
- Entrada: primera fila no tardía con señal. No se abre otra hasta pasar `hz+1` velas (misma regla que el backtest).
- Resultado: +`k` ATR antes que −`k` ATR en `hz` velas, con velas cerradas posteriores. Se agrega a `outcomes.ndjson`.
- Para cambiar el motor o la estrategia, edita `engine.js` o `strategy.json` y sube `version`. `stats.json` separa los resultados por versión y motor, así no se reescribe el pasado.

## Verificar
- `node registry.mjs verify` recalcula las cadenas y lista huecos.
- Borrar filas del final no rompe la cadena: eso solo lo delatan las anclas semanales (release inmutable con las cabezas de la cadena). Con la CLI de GitHub: `gh release verify ancla-AAAA-MM-DD`.
- Si el registro queda más de 4 velas atrasado, o vacío, el workflow falla y GitHub te avisa.

## Límites de esta fase
- Sin cruce con un segundo exchange ni registro de derivados (`compa.json`).
- La app aún no lee `stats.json`.
- La fecha de un commit no prueba nada por sí sola; las anclas sí.
- Probado con velas simuladas (`node --test`), no con Binance en vivo: revisa la primera corrida en Actions.
