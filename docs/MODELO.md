# Modelo de mecánica respiratoria

Documento de referencia de `js/physics.js`. Todo lo que dibuja la interfaz sale de estas ecuaciones. Unidades: presiones en cmH₂O, volúmenes en L, flujos en L/s, tiempos en s.

## 1. Estructura

Un solo compartimento alveolar conectado a la atmósfera por una vía aérea con resistencia R. El pulmón (compliance C_L) y la pared torácica (compliance C_cw) están **en serie**: el pulmón tiende a colapsar, la pared tiende a expandirse, y el espacio pleural queda entre ambos.

| Símbolo | Significado |
|---|---|
| P_ao | presión en la apertura de la vía aérea (0 en respiración espontánea; PEEP/CPAP o presión del ventilador) |
| P_mus | presión generada por los músculos inspiratorios (≥ 0, reduce P_pl) |
| P_alv | presión alveolar manométrica |
| P_pl | presión pleural |
| P_tp | presión transpulmonar = P_alv − P_pl |
| V, ΔV | volumen pulmonar y su desviación respecto a la CRF |
| C_L, C_cw, C_rs | compliances del pulmón, de la pared y del sistema |
| R, V̇ | resistencia de la vía aérea y flujo |

## 2. Ecuaciones

**Retroceso elástico.** Con volúmenes de reposo del pulmón (V₀L) y de la pared (V_cw0):

```
Ptp(V) = (V − V0L) / CL            retroceso pulmonar
Ppl(V) = (V − Vcw0) / Ccw − Pmus   la pared se relaja hacia Vcw0; el esfuerzo la baja
```

**Capacidad residual funcional (CRF)** es el volumen donde ambas fuerzas se equilibran sin esfuerzo ni presión, es decir P_tp = −P_pl:

```
CRF = (V0L/CL + Vcw0/Ccw) / (1/CL + 1/Ccw)
Ppl0 = (CRF − Vcw0)/Ccw        Ptp0 = (CRF − V0L)/CL = −Ppl0
```

Con V₀L = 1,5 L, V_cw0 = 3,5 L y C_L = C_cw = 0,20 L/cmH₂O resulta CRF = 2,5 L y P_pl en reposo = −5 cmH₂O. Si se pierde retroceso elástico (enfisema), V₀L sube y la CRF sube con él; si la pared se vuelve rígida (obesidad), C_cw baja y la CRF cae. Por eso estos valores no se fijan a mano en cada escenario: se derivan de los parámetros.

**Compliance del sistema:** `1/C_rs = 1/C_L + 1/C_cw`.

**Ecuación del movimiento** (balance de presiones en el sistema respiratorio):

```
Pao + Pmus = ΔV / Crs + R · V̇
V̇ = (Pao + Pmus − ΔV/Crs) / R
```

De ahí salen las presiones medibles, sin términos de ajuste:

```
Palv = Pao − R · V̇ = ΔV / Crs − Pmus
Ppl  = Ppl0 + ΔV / Ccw − Pmus
Ptp  = Palv − Ppl = Ptp0 + ΔV / CL          (el esfuerzo muscular se cancela)
```

`P_tp = P_alv − P_pl` se cumple por construcción y `P_tp = P_tp0 + ΔV/C_L` es una comprobación independiente que ejecutan las pruebas.

**Constante de tiempo:** `τ = R · C_rs`. Tras relajar los músculos el volumen decae como `ΔV(t) = ΔV₀ · e^(−t/τ)`; a los 3τ queda un 5 %.

## 3. Impulso respiratorio

La fase del ciclo avanza a `RR/60` ciclos por segundo (se acumula, por lo que cambiar la frecuencia en caliente no produce saltos). La inspiración dura `T_i = T / (1 + I:E)`.

- **Espontáneo:** `P_mus(t) = P_mus,max · sin(π t / T_i)` durante la inspiración y 0 después. La espiración es pasiva. `P_ao = PEEP` (CPAP).
- **Presión controlada (PCV):** `P_ao = PEEP + ΔP · s(t)`, con s(t) una escalera suave (tiempo de subida min(0,15 s; T_i/4)). No hay esfuerzo muscular.

## 4. Atrapamiento aéreo y PEEP intrínseca

No se programa: **emerge**. Si `T_e < ~3τ`, la espiración no termina antes de la siguiente inspiración y el volumen al final del ciclo queda por encima de la CRF. La PEEP intrínseca que muestra la interfaz es `max(0, P_alv al final de la espiración − PEEP)`.

**Limitación espiratoria al flujo (simplificación).** En enfisema y asma las vías aéreas se estrechan o colapsan al espirar. El modelo lo aproxima con una resistencia mayor solo cuando el flujo es espiratorio, `R_esp = R · k` (k = 2,0 en enfisema; 1,8 en asma). El flujo sigue siendo continuo en V̇ = 0.

## 5. Ley de Boyle con glotis cerrada

Con la vía aérea ocluida (maniobra de Müller) no hay flujo y el gas alveolar queda aislado. Partiendo de la CRF (V₀) y con gas isotermo:

```
(Patm + Palv) · (V0 + ΔV) = Patm · V0        Boyle
Palv = ΔV/Crs − Pmus                          equilibrio de presiones
```

Eliminando P_alv queda una ecuación cuadrática en ΔV:

```
E·ΔV² + (E·V0 + Patm − Pmus)·ΔV − Pmus·V0 = 0,    E = 1/Crs
```

cuya raíz positiva se evalúa en `boyleOcclusion()`. Con P_mus = 10 cmH₂O, E = 10 cmH₂O/L y V₀ = 2,5 L resulta ΔV ≈ 24 mL y P_alv ≈ −9,8 cmH₂O: la presión cae casi lo que vale el esfuerzo mientras el volumen apenas cambia, porque 1 atm ≈ 1033 cmH₂O hace al gas muy poco compresible a estas presiones. La interfaz muestra `(P_atm + P_alv)·V = P_atm·V₀` con los números en vivo.

## 6. Método numérico

Integración de V con **Runge–Kutta de orden 4**, paso fijo de 5 ms, con el impulso evaluado en los cuatro subpasos. Es estable mientras `h < 2,78·τ`; el menor τ de los escenarios es 0,10 s. La interfaz solo lee el estado; no hay amortiguamiento artificial.

## 7. Curva fantasma «sano, mismo V_T»

Los lazos comparan al paciente con un pulmón sano ventilado con la misma frecuencia, I:E y PEEP, cuya amplitud (P_mus o ΔP) se busca por bisección para que mueva el mismo volumen corriente. Así las diferencias de pendiente (compliance) y de forma (resistencia) son comparables.

## 8. Verificación

Las pruebas de `tests/physics.test.js` fijan este comportamiento:

- CRF = 2,5 L, P_pl0 = −5, C_rs = 0,10, τ = 0,20 s en el pulmón sano.
- `P_tp = P_alv − P_pl` y `P_tp = P_tp0 + ΔV/C_L` en todos los escenarios, modos y fases.
- Elastancia estática del sistema = 1/C_L + 1/C_cw. Esta prueba es la regresión de un error de signo de una versión anterior, en la que el pulmón y la pared se restaban.
- Relajación exponencial: ΔV(τ) = ΔV₀/e con error < 10⁻⁴ L.
- La presión positiva ventila (V_T ≈ ΔP·C_rs).
- La PEEP desplaza el volumen de reposo ΔV = PEEP·C_rs.
- Atrapamiento aéreo en enfisema y asma, y no en el sano.
- Boyle: (P_atm + P_alv)(V₀ + ΔV) = P_atm·V₀ con error relativo < 10⁻⁶.
- El flujo integrado reproduce ΔV, la fase es continua al cambiar RR y ningún escenario se sale de rango en los extremos de los controles.

## 9. Límites

- Modelo lineal: sin curva P–V sigmoide, sin puntos de inflexión ni histéresis de tejido.
- Un solo compartimento: no hay heterogeneidad regional ni constantes de tiempo distintas por zona.
- Resistencia lineal: no se modela el flujo turbulento ni la compresión dinámica de las vías (salvo la aproximación de R espiratoria).
- Sin intercambio gaseoso ni control químico de la ventilación.
- Valores de escenarios: órdenes de magnitud didácticos. No son datos de un paciente ni sirven para decisiones clínicas.

## 10. Referencias

Para contraste del lector (los valores del simulador son didácticos):

- West JB. *Respiratory Physiology: The Essentials.* Wolters Kluwer.
- Hall JE. *Guyton and Hall Textbook of Medical Physiology.* Elsevier.
- Otis AB, Fenn WO, Rahn H. Mechanics of breathing in man. *J Appl Physiol.* 1950;2:592–607.
- Amato MBP et al. Driving pressure and survival in the acute respiratory distress syndrome. *N Engl J Med.* 2015;372:747–755.
