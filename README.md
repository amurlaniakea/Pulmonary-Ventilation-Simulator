# Pulmonary Ventilation Simulator

[![CI](https://github.com/amurlaniakea/Pulmonary-Ventilation-Simulator/actions/workflows/ci.yml/badge.svg)](https://github.com/amurlaniakea/Pulmonary-Ventilation-Simulator/actions/workflows/ci.yml)
[![Licencia: AGPL-3.0-or-later](https://img.shields.io/badge/licencia-AGPL--3.0--or--later-blue.svg)](LICENSE)
[![DOI](https://zenodo.org/badge/DOI/10.5281/zenodo.24965497.svg)](https://doi.org/10.5281/zenodo.24965497)

**Simulador interactivo de mecánica respiratoria para docencia de fisiología y medicina.** Un pulmón y una pared torácica en serie, con vía aérea resistiva, respiran en tiempo real delante de ti: ves moverse las costillas, el diafragma y el pulmón, y lees a la vez las presiones alveolar, pleural y transpulmonar, el flujo y el volumen como en el monitor de un ventilador.

**Demo en vivo:** <https://amurlaniakea.github.io/Pulmonary-Ventilation-Simulator/> · Interfaz en español, inglés y francés · Sin dependencias, funciona sin conexión.

![Simulador mostrando un escenario de enfisema con atrapamiento aéreo](docs/img/simulador.png)

## Qué permite entender

- Por qué la presión pleural en reposo es negativa y cómo cambia durante la inspiración.
- La diferencia entre compliance del pulmón (C_L), de la pared torácica (C_cw) y del sistema (C_rs).
- Qué cambia en enfisema, fibrosis, asma, SDRA y obesidad, y por qué cada una altera una pieza distinta del modelo.
- La constante de tiempo τ = R·C_rs y el atrapamiento aéreo (PEEP intrínseca) cuando la espiración no termina.
- La presión de distensión ΔP = V_T/C_rs en ventilación mecánica.
- La ley de Boyle con la glotis cerrada: la presión alveolar cae varios cmH₂O mientras el volumen casi no cambia.

## Qué incluye

- **Esquema anatómico animado** (SVG): caja torácica, pulmones con lóbulos y árbol bronquial, pleura coloreada según P_pl, diafragma, corazón y un alvéolo ampliado con las presiones que actúan sobre su pared. El calibre bronquial sigue la resistencia (R ∝ r⁻⁴).
- **Curvas en el tiempo estilo ventilador:** presiones, flujo y volumen con unidades, autoescala estable, fases inspiratorias sombreadas y barrido con cursor.
- **Lazos presión–volumen** (pulmón, pared torácica o sistema) con la recta de compliance, y **lazos flujo–volumen**, ambos comparados con un pulmón sano que mueve el mismo volumen corriente.
- **Seis escenarios clínicos** con resumen, qué observar y preguntas para el aula, más controles libres de C_L, C_cw, R_aw, esfuerzo o ΔP, PEEP/CPAP, frecuencia y relación I:E.
- **Modo espontáneo y presión controlada**, y maniobra de glotis cerrada.
- **Ecuaciones con los valores en vivo** que el alumno puede comprobar a mano.
- Tema claro y oscuro, velocidad de simulación 0,25× a 2×, accesible con teclado.

## El modelo en breve

```
Pao + Pmus = ΔV / Crs + R · V̇            ecuación del movimiento
1/Crs = 1/CL + 1/Ccw                      pulmón y pared en serie
Palv = Pao − R · V̇ = ΔV / Crs − Pmus      presión alveolar
Ppl  = Ppl0 + ΔV / Ccw − Pmus             presión pleural
Ptp  = Palv − Ppl                         presión transpulmonar
(Patm + Palv)(V0 + ΔV) = Patm · V0        Boyle, glotis cerrada
```

La derivación completa, las unidades, el método numérico (RK4) y las simplificaciones están en [docs/MODELO.md](docs/MODELO.md).

## Escenarios

Valores **didácticos** (órdenes de magnitud de la bibliografía, no datos de un paciente). C en L/cmH₂O, R en cmH₂O·s/L.

| Escenario | C_L | C_cw | R_aw | R espiratoria | CRF | C_rs | τ | Modo | V_T | PEEP intrínseca |
|---|---|---|---|---|---|---|---|---|---|---|
| Sano | 0,20 | 0,20 | 2,0 | 2,0 | 2,50 L | 0,100 | 0,20 s | espontáneo | 516 mL | 0,0 |
| Enfisema / EPOC | 0,45 | 0,20 | 7,0 | 14,0 | 3,32 L | 0,138 | 0,97 s | espontáneo | 417 mL | 1,6 |
| Fibrosis pulmonar | 0,05 | 0,20 | 2,5 | 2,5 | 1,80 L | 0,040 | 0,10 s | espontáneo | 379 mL | 0,0 |
| Crisis asmática | 0,19 | 0,20 | 12,0 | 21,6 | 2,47 L | 0,097 | 1,17 s | espontáneo | 343 mL | 2,1 |
| SDRA en ventilador | 0,03 | 0,20 | 4,0 | 4,0 | 1,60 L | 0,026 | 0,10 s | PCV, ΔP 15 + PEEP 8 | 391 mL | 0,0 |
| Obesidad | 0,20 | 0,08 | 3,0 | 3,0 | 2,26 L | 0,057 | 0,17 s | espontáneo | 482 mL | 0,0 |

## Uso local

No requiere instalación ni dependencias. Abre `index.html` en un navegador o sirve la carpeta:

```bash
python3 -m http.server 8000
# abre http://localhost:8000
```

## Pruebas

```bash
node --test tests/*.test.js
```

Las pruebas comprueban el modelo contra soluciones analíticas (relajación exponencial con τ = R·C_rs, desplazamiento de volumen por PEEP, Boyle), identidades de presión, estabilidad en los extremos de los controles, paridad de claves en los tres idiomas, cabeceras de licencia y que la interfaz no dependa de recursos externos. Funcionan con Node 20 y 22.

## Estructura

```
index.html            interfaz
css/styles.css        estilos (tema claro y oscuro)
js/physics.js         modelo de mecánica respiratoria (también usable desde Node)
js/presets.js         escenarios clínicos y rangos de los controles
js/anatomy.js         esquema anatómico SVG
js/charts.js          curvas y lazos en Canvas 2D
js/i18n.js            textos ES/EN/FR
js/app.js             bucle de simulación e interfaz
tests/                pruebas con node:test
docs/MODELO.md        derivación del modelo y límites
```

## Límites y aviso

Modelo lineal de un compartimento con la pared torácica en serie. No incluye curva P–V sigmoide, heterogeneidad regional, flujo turbulento ni intercambio gaseoso, y la limitación espiratoria al flujo se aproxima con una resistencia espiratoria mayor. La escala del dibujo está exagerada para que el movimiento se vea.

**Herramienta educativa. No sirve para el diagnóstico ni para decidir tratamientos.**

## Cómo citar

DOI: [`10.5281/zenodo.24965497`](https://doi.org/10.5281/zenodo.24965497). Los metadatos están en [CITATION.cff](CITATION.cff) (GitHub ofrece «Cite this repository»). BibTeX:

```bibtex
@software{sordo_pulmonary_ventilation_simulator_2026,
  author  = {Sordo Martínez, Pedro},
  title   = {Pulmonary Ventilation Simulator},
  year    = {2026},
  version = {0.2.0},
  doi     = {10.5281/zenodo.24965497},
  url     = {https://github.com/amurlaniakea/Pulmonary-Ventilation-Simulator},
  license = {AGPL-3.0-or-later}
}
```

## Licencia

[AGPL-3.0-or-later](LICENSE). Si ofreces este software modificado como servicio en red, debes publicar tus cambios bajo la misma licencia.

---

## 📧 Contacto

- **Autor:** Pedro Sordo Martínez
- **Email:** amurlaniakea@gmail.com
- **DEV Blog:** [MagoPredator](https://dev.to/magopredator)

*Tecnósfera al servicio de la Biósfera.* · *La Paz Es El Camino.*

© 2026 Pedro Sordo Martínez · **MagoPredator** SPAIN
