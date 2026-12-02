<!-- SPDX-License-Identifier: AGPL-3.0-or-later -->

# Pulmonary-Ventilation-Simulator

Simulador interactivo de **mecánica respiratoria y distensibilidad pulmonar** basado en un modelo de dos compartimentos (caja torácica/espacio pleural y alvéolos conectados mediante una vía aérea resistiva) y en las leyes de los gases ideales, con especial énfasis en la **ley de Boyle**.

**Demo en vivo (GitHub Pages):** `https://amurlaniakea.github.io/Pulmonary-Ventilation-Simulator/`

## Modelo físico y fisiológico

El simulador representa el sistema respiratorio como dos compartimentos acoplados mecánicamente:

1. **Caja torácica y espacio pleural:** el esfuerzo muscular inspiratorio o las variaciones de presión pleural ($P_{pl}$) modifican el volumen torácico y transmiten fuerzas elásticas al parénquima pulmonar.
2. **Compartimento alveolar y vía aérea resistiva:** el flujo aéreo ($\dot{V}$) entre la boca/atmósfera ($P_{ao}$) y los alvéolos ($P_{alv}$) está gobernado por el gradiente de presión y la resistencia de la vía aérea ($R_{aw}$):

   $$\dot{V} = \frac{P_{ao} - P_{alv}}{R_{aw}}$$

3. **Distensibilidad y retroceso elástico:** la relación entre el cambio de volumen ($\Delta V$) y la presión transpulmonar ($P_{tp} = P_{alv} - P_{pl}$) viene dada por la distensibilidad estática ($C_L$):

   $$C_L = \frac{\Delta V}{\Delta P_{tp}}$$

   La elastancia ($E_L = 1 / C_L$) refleja la tendencia del tejido pulmonar a recuperar su volumen de reposo.

## Uso local

No requiere dependencias externas. Puedes abrir `index.html` en un navegador o ejecutar un servidor local desde `~/projects/Pulmonary-Ventilation-Simulator` con `python3 -m http.server 8000` y abrir `http://localhost:8000`.

## Licencia y autoría

- **Autor:** Pedro Sordo Martínez (`amurlaniakea@gmail.com`)
- **Licencia:** `AGPL-3.0-or-later` (ver `LICENSE`)
