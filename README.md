# Seguimiento de cierre de proyectos · VRI UNAJ

Página web para seguir el cierre de los proyectos de investigación: panel general, avance por concurso, comunicaciones con tesistas (con evidencia) y logros por gestor y año. No necesita servidor. Se abre con doble clic en `index.html` o desde GitHub Pages.

## Uso diario

1. Ingrese y elija su nombre en **Registro como**.
2. Abra un proyecto y use **Registrar comunicación** para anotar llamadas, cartas o reuniones y adjuntar la evidencia.
3. Cuando salga la resolución, cambie el estado a **Cerrado** en **Actualizar estado**. El panel se actualiza solo.
4. En **Concursos** están todos los proyectos agrupados por concurso. Ahí mismo se cambia el estado, la adenda, la ampliación y el gestor: se guarda al elegir.
5. Si todavía no sale la resolución, use el estado **Falta resolución**.

## Trabajar en equipo con OneDrive

Funciona en computadora, con Chrome o Edge. En celular solo se ven los datos publicados.

**Una sola vez, quien prepara la carpeta:**

1. En la OneDrive compartida, cree una carpeta, por ejemplo `Seguimiento VRI`.
2. Copie dentro `privado/contactos.json` (celulares, DNI y domicilios).

**Una vez en cada computadora:**

1. Entre a OneDrive en Windows con la cuenta compartida y espere a que aparezca la carpeta.
2. Abra la página, ingrese y pulse **Conectar OneDrive → Elegir carpeta**. Elija `Seguimiento VRI`.
3. Permita guardar cambios. Si el navegador ofrece «Permitir en todas las visitas», elíjalo.

Desde ahí, lo que registra cada gestor aparece solo en las demás computadoras, normalmente en menos de un minuto. El botón de arriba muestra **OneDrive al día**.

- La página crea en la carpeta un archivo `seguimiento-….json` por equipo y la subcarpeta `evidencias`. No los edite, renombre ni borre.
- Si dos personas cambian el mismo dato, queda el último cambio.
- Sin la carpeta conectada, lo registrado queda solo en ese navegador. **Compartir → Descargar respaldo** sirve para pasarlo a otro equipo.

## Estados

| Estado | Regla usada al cargar los Excel |
|---|---|
| Vigente | En ejecución, o con modificación o ampliación aprobada |
| Para ampliación | Con solicitud en curso, o con nota de que necesita ampliación |
| Pendiente de cierre | Plazo terminado y sin estado en la hoja resumen |
| En trámite de cierre | «En evaluación» o «Para aprobación en sesión de Consejo» |
| Falta resolución | «Cerrado» en la hoja resumen, pero sin número de resolución |
| Cerrado | «Cerrado» y con número de resolución |
| Cancelado | Cancelado, o con renuncia |

## Actualizar los datos desde los Excel

Con los Excel en esta carpeta:

```
pip install openpyxl
python tools/extraer.py
node tools/cifrar.mjs
```

El segundo paso pide el usuario y la contraseña de ingreso. Para cambiar la contraseña, repita solo ese paso. Los registros hechos en la página se conservan. Si cambiaron celulares, DNI o domicilios, copie de nuevo `privado/contactos.json` a la carpeta de OneDrive.

## Publicar en GitHub Pages

Suba la carpeta a un repositorio y active **Settings → Pages → Deploy from a branch → main / (root)**. El archivo `.gitignore` ya excluye los Excel, los datos personales y los respaldos: no los suba a mano.

## Seguridad

- Los datos publicados van cifrados con el usuario y la contraseña. **La protección vale lo que valga la contraseña**: el archivo cifrado es descargable, y una clave corta o previsible se puede adivinar. Use una frase larga.
- Celulares, DNI y domicilios nunca se publican: están en `contactos.json`, dentro de la carpeta de OneDrive. Los ve quien tenga acceso a esa carpeta.
- Lo registrado no está cifrado ni en OneDrive ni en el navegador. No use computadoras de uso público.
- Un acceso compartido no prueba quién hizo cada registro: el nombre sale de **Registro como**.

## Pruebas

`node --test tests/core.test.js`
