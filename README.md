# Casino de Hábitos

App web de hábitos con mecánica de tragamonedas: cumples un hábito, sacas un clip de color al azar, apuestas clips en la ruleta y llenas frascos con hitos.

## Reglas
- **Clips:** cada vez que llegas al mínimo de un hábito sale un clip: 6 colores con la misma probabilidad o dorado (2 %).
- **Apuesta:** 1 clip = Tier 1 · 2 del mismo color = Tier 2 · 3 del mismo color o 1 dorado = Tier 3. Si la ruleta cae por encima de tu nivel, cobras tu nivel.
- **Ruleta principal (50 casillas):** Tier 1, Tier 2, Tier 3, Bonus y Jackpot. El Jackpot paga al nivel con el que giraste.
- **Bonus:** cobras el premio máximo de tu nivel y giras la ruleta bonus: 25 %, 50 % o 75 % de descuento en el próximo clip durante 10 minutos, Gratis (+1 clip) o Extra (giras otra vez).
- **Frascos:** los clips que apuestas caen en el frasco de su hábito. Al llegar a Mini, Mid y Moonshot canjeas el premio que definiste.

Todo se configura en **Ajustes**. Los datos se guardan en el navegador y, si entras con GitHub, en la nube.

## Nube

Usa el mismo proyecto de Supabase que Bestiario y Orfeo, con la tabla `casino` (ver `schema.sql`) y el mismo login con GitHub. La dirección `https://antoniotecuenta.github.io/casino-habitos/` tiene que estar en **Authentication → URL Configuration → Redirect URLs**.

Con dos dispositivos gana la versión modificada más recientemente.

## Para hacer cambios

Si el celular no ve la versión nueva, sube el número en `sw.js` (`casino-v1` → `casino-v2`).
