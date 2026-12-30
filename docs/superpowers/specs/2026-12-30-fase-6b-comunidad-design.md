# Fase 6b · Comunidad: diseño

- Fecha: 2026-12-30
- Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7, §9 fila 6b), de `docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md` y de `docs/superpowers/specs/2026-12-29-fase-6c-friccion-design.md`. Esos documentos siguen siendo la fuente de verdad; este fija las decisiones de la 6b.
- Decisiones del usuario (2026-12-30):
  - **solo reseña quien usó el plan en un viaje que ya empezó** (enfoque A);
  - la propuesta de Claude se aprueba entera:
    - las reseñas llevan estrellas, etiquetas, texto y fotos, y el creador no las responde;
    - el perfil público va sin «Seguir»;
    - la insignia «Plan probado» la pide el creador y la decide la revisora con pruebas delante;
    - las denuncias van a una bandeja de las revisoras y nada se oculta solo;
    - entra «Dejar de ver planes de X»;
    - la fase empieza con la deuda de la 6a y la 6c;
  - **las fotos de quien borra su cuenta se quitan de los planes de otras personas** (enfoque B). En la fase 9, quien compre un plan se quedará con una copia fija de la versión que pagó, fotos incluidas.
- Bocetos de la 6b:
  - nuevos: 29 (`PerfilPublico`), 33 (`Valorar`), 34 (`PlanProbado`), 37 (`Resenas`), 61 (`Denunciar`) y 62 (`DenunciaEnviada`);
  - lo que la 6a dejó sin pintar a propósito:
    - 6 y 99 (`Plan`, `PlanGratis`): nota, número de reseñas, «Plan probado» y «Denunciar este plan»;
    - 5 (`Descubrir`) y 36 (`Buscar`): la nota en las tarjetas, «Plan probado» y el orden «Mejor valorados»;
    - 138 (`Filtros`): el bloque «Confianza»;
    - 9 y 105 (`Publicar2`, `Publicar2Gratis`): «Solicitar la insignia "Plan probado"»;
    - `VisorFoto`: «Denunciar foto»;
    - 140 (`NuevaLista`): «Pública en mi perfil».

  Están en `disenos/*.dc.html`, sin seguimiento en git. Sus datos son orientativos (precios, «Seguir», «Dónde ha estado» con datos inventados); **el aspecto visual sí se sigue**. Lo que en ellos es de otra fase no se pinta (§3).

## 1. Qué es y por qué

Con la 6a y la 6c, el catálogo tiene planes que se publican, se revisan, se buscan y se usan. Lo que falta es **confianza**: saber si un plan funciona de verdad y quién está detrás. Esta fase añade:

- **reseñas y valoraciones** de gente que de verdad viajó con el plan;
- el **perfil público** del creador;
- la insignia **«Plan probado»**, que dice que el creador hizo el viaje;
- **denuncias** de planes, fotos, reseñas y listas, y una bandeja donde las revisoras las **moderan**;
- **listas públicas** en el perfil.

Una nota alta tiene que significar «gente que lo usó en un viaje dice que funciona», no «sus amigos le dieron cinco estrellas». Por eso solo reseña quien lo usó.

**Cómo sabremos que está hecha** (fila 6b: «reseñar y moderar»):
- una persona que usó un plan en un viaje lo reseña con foto, y la nota sale en la ficha, en las tarjetas y en el perfil del creador;
- otra persona la denuncia, una revisora la oculta desde la bandeja, y el autor y la denunciante reciben el aviso.

## 2. Objetivos

### 2.1 Deuda de la 6a y la 6c (tarea 1)

Va primero, como en las fases 4 y 6a. Ordenada por lo que nota el usuario. Sale de los «Pendientes» de las PR #19 y #20 y de `docs/fases/fase-6a-checklist.md` y `docs/fases/fase-6c-checklist.md`.

1. **Lo que nota el usuario:**
   - una foto publicada que se mueve de parada en el viaje desaparece de una de las dos paradas al enviar la versión nueva;
   - volver a difuminar, sin el viaje, una foto que solo existe difuminada da 404;
   - el candado de «Solo tú» solo sale en la pantalla de fotos de la parada (falta en el visor, en la hoja de personas y en la vista previa);
   - los borradores guardados antes de la 6c pueden tener fotos «Solo tú» elegidas con «Elegir todas», y el paso 4 no avisa;
   - un resumen borrado o una categoría quitada vuelven a rellenarse en la siguiente visita;
   - un recuerdo en cola que falla para siempre no se puede editar, y su nota se pierde con «Quitar»;
   - las acciones del visor y las filas de la ficha del viaje sin red tienen la pista de accesibilidad, pero no un texto visible.
2. **Robustez:**
   - el borrador no se protege contra ediciones desde dos dispositivos a la vez (falta `If-Match`);
   - el límite de la búsqueda va por IP y tiene que ir por perfil cuando hay sesión;
   - una clave de «Usar» puede quedarse ocupada 24 h si el Worker cae a mitad, y las filas de `use_requests` no se purgan;
   - las filas de `plan_uses` sobreviven al borrado de su viaje (la 6b las necesita limpias, §6.2);
   - con la app abierta y reenganches seguidos, los 5 reintentos pasajeros pueden agotarse antes de 75 s.
3. **Código y tests:**
   - los contadores del perfil (`counters`) salen siempre a 0 (`perfil/application/profile-use-cases.ts`): la 6b los necesita reales;
   - tests que faltan: cero consejos en `PlanScreen` y `ReviewPlanScreen`; dejar de guardar un plan sin red;
   - «y» → «e»: falta la excepción de «hi» + vocal;
   - el contador de toques sale con 1 cuando falta el archivo, y `lint-maestro` no entra en `e2e/comun`.

Lo que no quepa en la tarea 1 se apunta en la checklist de la 6b con su motivo.

### 2.2 Reseñas y valoraciones (bocetos 33 y 37)

1. **Quién puede reseñar** (decisión del usuario):
   - cualquier miembro con cuenta de un viaje donde se usó el plan con «Usar este plan» (`plan_uses`), cuando ese viaje ya ha empezado (su fecha de inicio, en la zona horaria del destino, ya ha llegado);
   - «Añadir a mi día» con una parada suelta no cuenta [decisión de Claude: no es haber viajado con el plan];
   - reseñan los roles que viajan: organizador, viajero y «Solo gastos». No reseñan «Solo ver» ni las fichas sin cuenta (`viewer` y `guest` en `grupo.participants`) [decisión de Claude: «Solo ver» suele ser alguien que sigue el viaje desde casa];
   - quien salió del grupo cuenta solo si salió después de que el viaje empezara [decisión de Claude];
   - lo que se comprueba es el momento de escribir: una reseña ya escrita no se borra si después se borra el viaje, la persona sale del grupo o cambia de rol. La reseña guarda una copia del viaje con el que se usó (fechas y zona horaria) [decisión de Claude: si no, la nota bajaría cada vez que alguien ordena sus viajes viejos]. Editarla tampoco vuelve a comprobarlo;
   - el autor no reseña su propio plan, y los planes de la app (los de partida) sí se pueden reseñar;
   - una reseña por persona y plan, aunque lo haya usado en varios viajes.
2. **Dónde se ofrece:**
   - en la ficha del plan, «Escribir reseña» solo sale a quien puede reseñar. A quien no puede, la lista de reseñas le dice «Solo pueden reseñar quienes viajaron con este plan»;
   - en el viaje: al día siguiente del último día del viaje, un aviso dentro de la app «¿Qué tal fue <plan>?» lleva a Valorar [decisión de Claude: es el momento del boceto, «¿Qué tal fue Kioto en 3 días?»]. Un aviso por plan y viaje.
3. **Qué lleva una reseña** (boceto 33):
   - de 1 a 5 estrellas, obligatorias, con su texto: 1 «Malo», 2 «Flojo», 3 «Bien», 4 «Muy bueno», 5 «Excelente»;
   - etiquetas opcionales «¿Qué destacarías?», de una lista fija: «Horarios exactos», «Precios al día», «Fácil de seguir», «Muy bien elegido» y «Poco realista»;
   - texto opcional de hasta 1000 caracteres, en texto plano;
   - hasta 6 fotos opcionales y ningún vídeo [decisión de Claude: el vídeo no está en el boceto y llena R2];
   - la cabecera muestra el plan, su autor y las fechas del viaje de quien reseña («viaje del 14 al 17 oct»).
4. **Fotos de la reseña:**
   - se eligen del álbum del viaje con el que se usó el plan o de la galería del móvil, con el mismo recorrido sin metadatos de la fase 5;
   - cada foto pasa por la pregunta de personas de la 6c y, si hace falta, por el difuminado;
   - la foto publicada es una copia, como en los planes: borrarla del viaje no rompe la reseña;
   - «ninguna foto con personas sin preguntar» vale también aquí.
5. **Publicar, editar y borrar:**
   - la reseña sale al momento, sin revisión previa; la moderación llega por las denuncias;
   - su autor la edita o la borra cuando quiera, y la editada lleva «editada»;
   - una reseña ocultada por moderación no se puede editar. Si su autor la borra, se borran su texto y sus fotos, pero queda la marca y esa persona no puede volver a reseñar ese plan [decisión de Claude: si no, borrar y volver a escribir desharía la moderación];
   - se guarda con qué versión del plan se viajó.
6. **Lista de reseñas** (boceto 37):
   - nota media con un decimal, número de reseñas y barras de 5 a 1;
   - filtros «Todas» y «Con fotos»; orden «Más recientes»;
   - cada reseña muestra la inicial, el nombre, mes y año del viaje, «viajó con este plan», las estrellas, las etiquetas, el texto y las fotos. Se abre el visor desde cada foto;
   - la ficha del plan enseña las 2 más recientes y «Ver las N reseñas».
7. **La nota:**
   - es la media de las estrellas de las reseñas visibles;
   - se muestra desde la primera reseña. Sin reseñas, no sale nada [decisión de Claude];
   - sale en las tarjetas de Descubrir y Buscar, en la ficha y en el perfil del creador (la media de todas las reseñas de sus planes).
8. **Avisos:**
   - el creador recibe «Nueva reseña en <plan>» si tiene activada la preferencia `salesAndReviews`, que ya existe y que hoy nadie consulta;
   - no hay avisos push (siguen aplazados con la beta).

### 2.3 Perfil público (boceto 29)

1. **Quién lo tiene:**
   - todo creador con al menos un plan publicado tiene una página de perfil, porque su nombre ya sale en sus planes;
   - con «Perfil público» apagado en Privacidad, la página solo enseña el nombre, la inicial, los planes publicados y los números;
   - con «Perfil público» encendido, enseña además el `@usuario`, la ciudad, la bio y sus listas públicas;
   - quien no tiene planes y no tiene el perfil público no tiene página (404, como hoy).
   - [decisión de Claude: así no se enseña la ciudad ni la bio de nadie que no lo haya pedido, y el nombre que ya sale en sus planes lleva a algo]
2. **Qué enseña:**
   - los números del boceto: «planes» (publicados y visibles), «viajeros» (la suma de los usos de sus planes) y «valoración» (§2.2.7, solo con alguna reseña);
   - la línea «Plan probado · <texto>» si alguno de sus planes tiene la insignia;
   - «Dónde ha estado: N países · M ciudades», contado con las ciudades y los países de sus planes publicados, nunca con sus viajes [decisión de Claude: los viajes son privados];
   - la lista «Planes de <nombre>», con las tarjetas de siempre;
   - sus listas públicas, si las hay.
3. **Sin «Seguir»:** el botón no se pinta (§3).
4. **Cómo se llega:** al tocar el autor en la ficha del plan, en una reseña o en una tarjeta. Los planes de la app no llevan a perfil.
5. **Sin cuenta:** el perfil se ve sin cuenta, como la ficha.
6. **«Dejar de ver planes de X»:**
   - sale en Denuncia enviada (boceto 62) y en el menú del perfil público;
   - sus planes desaparecen de mi Descubrir y de mi Buscar, y ya no veo sus reseñas;
   - se deshace desde su perfil («Volver a ver sus planes») y desde Ajustes › Privacidad › «Creadores ocultos»;
   - la otra persona no lo sabe.

### 2.4 «Plan probado» (boceto 34 y paso 2 de publicar)

1. **Pedirla:**
   - el creador marca «Solicitar la insignia "Plan probado"» en el paso 2 de publicar (bocetos 9 y 105), con un enlace a «Qué significa "Plan probado"» (boceto 34);
   - se pide con la primera versión o con cualquier versión nueva;
   - los planes de la app no la piden.
2. **Las pruebas que ve la revisora**, en la pantalla de revisión, calculadas por la API:
   - por cada parada del plan, cuántas fotos del viaje de origen tiene, cuántas tienen fecha dentro de las fechas del viaje y del día que les toca, y cuántas se colocaron en la parada por la ubicación del móvil (y no a mano);
   - por cada día, la suma de duraciones y traslados frente a las horas del día, para ver si el recorrido es posible;
   - un resumen: «8 de 10 paradas con fotos del viaje con fecha y lugar».
3. **De dónde salen las pruebas:**
   - `medios` ya guarda `takenAt`, el día y la parada de cada foto, pero no la ubicación;
   - desde la 6b, al subir una foto se guarda **cómo se colocó**: por ubicación, por hora o a mano (`placedBy`), sin guardar nunca las coordenadas;
   - las fotos subidas antes de la 6b cuentan como colocadas «a mano» [decisión de Claude: no hay forma de saberlo y no se inventa].
4. **Decidir:**
   - la revisora aprueba o rechaza el plan como siempre y, aparte, concede o no la insignia, con un motivo si la niega;
   - el creador recibe el aviso;
   - negarla no impide publicar el plan.
5. **Después:**
   - una versión nueva conserva la insignia salvo que la revisora la quite al revisarla [decisión de Claude: quitarla por editar un consejo sería injusto];
   - la revisora puede quitarla de un plan publicado desde la bandeja de moderación, por ejemplo tras una denuncia de «Fotos que no son suyas».
6. **Dónde se ve:**
   - la etiqueta «Plan probado» en la tarjeta, en la ficha y en el perfil;
   - al tocarla se abre el boceto 34.
7. **«Se mantiene al día»** (boceto 34, punto 3):
   - en la tarjeta de una parada, quien usó el plan en un viaje tiene «Avisar de un cambio» («Ha cerrado», «Ha cambiado el horario», «Ha cambiado el precio», «Otro»), con texto opcional;
   - el creador recibe el aviso y lo corrige con una versión nueva;
   - el texto del boceto «y a quien lo compró» se adapta a los planes gratis: «avisamos al creador» [decisión de Claude: no hay compras hasta la fase 9 ni avisos a quienes lo usaron].

### 2.5 Denuncias y moderación (bocetos 61, 62 y 63)

1. **Qué se denuncia:** un plan, una foto o un vídeo de un plan, una reseña (con sus fotos) y una lista pública.
2. **Quién denuncia:** solo con cuenta. Una denuncia por persona y cosa; repetirla no suma.
3. **Motivos:**
   - **plan** (los del boceto 61): «Información falsa o engañosa», «Fotos que no son suyas», «Contenido ofensivo o peligroso», «Spam o publicidad» y «Otro motivo»;
   - **foto o vídeo:** «Sale alguien que no quiere salir», «Foto que no es suya», «Contenido ofensivo» y «Otro motivo»;
   - **reseña:** «No viajó con este plan», «Contenido ofensivo», «Spam o publicidad» y «Otro motivo»;
   - **lista:** «Contenido ofensivo», «Spam o publicidad» y «Otro motivo».

   [decisión de Claude: el boceto solo da los del plan; los demás siguen su estilo]
4. **El formulario:**
   - «Cuéntanos más (opcional)», hasta 500 caracteres;
   - el texto del boceto: «Una persona del equipo lo revisará. El creador no sabrá quién ha denunciado.»
5. **Denuncia enviada** (boceto 62): con «Dejar de ver planes de X» (o «de las reseñas de X»), «Volver» e «Ir al inicio».
6. **Bandeja de moderación:**
   - solo para revisoras, en Perfil, junto a «Revisar planes»;
   - lista lo denunciado y abierto, agrupado por cosa, con el número de denuncias, los motivos y los textos, de lo más denunciado a lo menos;
   - cada fila abre la cosa en su contexto: la ficha, el visor, la reseña o la lista.
7. **Las acciones:**
   - **Ocultar:**
     - un plan pasa a «retirado», distinto del «oculto» del autor: no sale en Descubrir, Buscar ni el perfil, y el autor no puede volver a mostrarlo. Quien lo guardó sigue viéndolo con el aviso de la 6a;
     - una foto o un vídeo se quita del plan, y una versión nueva no puede volver a copiar esa misma foto del viaje (`sourceMediaId`) [decisión de Claude];
     - una reseña o una lista dejan de verse.

     Pide un motivo de las normas (boceto 63).
   - **Descartar:** cierra las denuncias sin tocar nada.
   - **Quitar la insignia** (§2.4.5), cuando la cosa es un plan.
8. **Avisos:**
   - el autor de lo ocultado recibe «Hemos retirado <cosa> por <motivo>» con un enlace a las normas;
   - cada persona que denunció recibe «Hemos revisado tu denuncia», sin más detalle [decisión de Claude: es lo que promete el boceto 62].
9. **Volver tras una retirada:**
   - un plan retirado vuelve si su autor envía una versión nueva y la revisora la aprueba;
   - una reseña, una foto o una lista ocultas no vuelven, pero su autor puede borrarlas (con la marca de §2.2.5 en las reseñas);
   - no hay recurso formal [decisión de Claude: con dos personas en el equipo, la versión nueva hace de recurso].
10. **Nada se oculta solo** (decisión del usuario), por muchas denuncias que haya.

### 2.6 Listas públicas (bocetos 122 y 140)

1. **Crear o editar una lista:** «Quién la ve» gana «Pública en mi perfil · Cualquiera puede verla».
2. **Si el perfil no es público,** elegirla pregunta «Tu perfil pasará a ser público» y, con el sí, enciende «Perfil público» [decisión de Claude: una lista pública necesita un perfil donde verse].
3. **Qué enseña:**
   - el nombre, la portada (la foto del primer plan con foto) y su contenido;
   - los planes, si están publicados y visibles; los demás no salen;
   - los lugares, que ya son una copia pública de una parada de un plan (nombre, tipo, barrio y coordenadas), con el plan del que salen.
4. **Dónde se ve:** en el perfil público y por su enlace, sin cuenta.
5. **Quién la cambia:** solo su dueña. Las listas de grupo siguen como en la 6a.
6. **Sin «Seguir»:** tampoco hay «Seguir lista» ni «Guardar lista» (§3).
7. **Al quitarla del perfil:** si su dueña apaga el perfil público, sus listas públicas pasan a «Solo yo».

### 2.7 Cuenta y datos

1. **Al borrar la cuenta:**
   - sus reseñas y sus fotos se borran, y las notas se recalculan;
   - sus denuncias se borran;
   - sus listas públicas se borran con sus listas.
2. **Fotos de esa persona en planes de otros** (decisión del usuario):
   - se quitan de todos los planes donde estén copiadas (`plan_media` con `sourceMediaId` de sus fotos), también de las versiones ya aprobadas, con el mismo mecanismo que «quitar una foto» de la moderación (§2.5.7);
   - el plan sigue publicado sin esas fotos y no pasa revisión otra vez;
   - quien usó el plan en un viaje deja de ver esas fotos en su viaje, porque el viaje las lee del plan; sus paradas no cambian;
   - el creador del plan recibe el aviso «Se han quitado N fotos de <plan> porque su autora borró su cuenta» [decisión de Claude: que no lo descubra él solo].
3. **«Descargar mis datos»** incluye mis reseñas, mis denuncias, los creadores que he ocultado y mis listas públicas.

## 3. No objetivos de la fase 6b

- Seguir a creadores o listas, y un feed de lo que publican (necesita avisos push, aplazados con la beta).
- Responder a una reseña, votarla como útil u ordenar por «Más útiles».
- Mensajes entre personas.
- Moderación automática, detección de caras o de texto ofensivo, y ocultar algo solo por el número de denuncias.
- Recurso formal de una retirada.
- Avatares y fotos de perfil (los bocetos usan la inicial).
- Precios, compras, «Gratis vs. pago» (boceto 101) y todo lo de pago de los bocetos (fases 8 y 9).
- «Encaja con mis fechas», el calendario (boceto 139) y el filtro de fechas (fase 7).
- Avisos a quienes usaron un plan cuando cambia (fase 9, con las compras).

## 4. Antiobjetivos

- Que reseñe alguien que no usó el plan en un viaje que ya empezó, o que una persona deje dos reseñas en el mismo plan.
- Que el creador sepa quién le ha denunciado.
- Que una foto de una reseña se publique con personas sin haberlo preguntado, o con su ubicación en los metadatos.
- Que el perfil público enseñe la ciudad, la bio o el `@usuario` de quien no lo encendió, o algo de sus viajes.
- Que se guarden las coordenadas de una foto para dar la insignia.
- Que un plan retirado por moderación vuelva sin revisión.
- Que una persona sin cuenta escriba, valore o denuncie.
- Que el módulo `comunidad` lea tablas de otro módulo.
- Que la nota se vea con datos de relleno.

## 5. Restricciones

- Coste cero: Postgres y R2, sin servicios nuevos.
- Funciona en Expo Go.
- Mismas reglas de módulos, contratos y tests que las fases anteriores (`tooling/boundaries/.dependency-cruiser.cjs`), con tests de integración con la API compuesta como en producción (`createApp`, repos Drizzle, `createDb` con `max: 1`), solo contra un Postgres de Docker desechable.
- Textos en español de España, en `es.json`. Lo que escribe la gente se trata como texto plano con longitud máxima.
- Límite de escrituras por perfil: reseñas, denuncias y avisos de cambio [decisión de Claude: unas 20 reseñas y 30 denuncias al día por perfil, el número exacto lo fija el plan].
- Leer reseñas, perfiles y listas públicas necesita red y lo dice como el resto. Lo guardado sin red de la 6a no cambia.

## 6. Cómo se construye

### 6.1 Enfoques considerados

**Quién reseña** (elegido por el usuario):
1. **Solo quien usó el plan en un viaje que ya empezó** (elegido). Notas creíbles; al principio habrá pocas.
2. Cualquiera con cuenta. Descartado: es fácil hacer trampa.

**Dónde vive cada pieza** (elegido por Claude, sigue la tabla de módulos del spec de arquitectura, §7):
1. **Repartido por dueño** (elegido):
   - un módulo nuevo `comunidad` para reseñas, denuncias, moderación, creadores ocultos y avisos de cambio;
   - «Plan probado» en `planes` (la tabla de arquitectura ya lo pone ahí);
   - el perfil público en `perfil`;
   - las listas públicas en `guardados`.
2. Todo dentro de `planes`. Descartado: rompe la tabla de módulos y `planes` ya es el módulo más grande.

**Cómo llega la nota a la búsqueda** (elegido por Claude):
1. **`comunidad` publica un evento cuando cambia la nota de un plan, y `planes` guarda una copia de la media y del número de reseñas en `plans`** (elegido). El orden «Mejor valorados» y el filtro «4,5 o más» van en la misma consulta de búsqueda.
2. Cruzar las dos tablas en la consulta. Descartado: rompe las fronteras entre módulos.

**Moderación** (elegido por el usuario): una bandeja manual para revisoras, sin ocultar nada solo.

### 6.2 Módulo `comunidad` (API, nuevo)

1. **Tablas, en el esquema `comunidad`:**
   - `reviews`: plan, autora, viaje con el que se usó, versión, estrellas, etiquetas, texto, estado (`visible` o `hidden`), creada, editada;
   - `review_media`: claves en R2 y personas (`none`, `blurred` o `permission`), como `plan_media`;
   - `reports`: quién denuncia, tipo y id de la cosa, motivo, texto, estado (`open`, `actioned` o `dismissed`) y la decisión (revisora, acción, motivo y fecha);
   - `hidden_creators`: quién oculta a quién;
   - `stop_notices`: plan, parada, quién avisa, tipo y texto.
2. **Puertos que declara** (los implementa `apps/api/src/app.ts`, como `authorNames`):
   - `ReviewEligibility`: dados un perfil y un plan, los viajes donde se usó el plan y de los que es miembro con un rol que reseña (§2.2.1, incluida la regla de quien salió), con sus fechas y su zona horaria. Se compone con `planes` (`plan_uses`), `viajes` (fechas) y `grupo` (miembros, rol y `leftAt`);
   - `ReviewerCheck`: si un perfil es revisor (el papel sigue en `planes.reviewers`);
   - `ModerationTargets`: ocultar un plan, una foto de plan o una lista, y quitar una insignia; cada acción la hace el módulo dueño;
   - `ReviewMediaWriter`: copiar o subir las fotos de la reseña por `medios`, con el recorrido sin metadatos;
   - `AuthorNames`: el nombre y el enlace al perfil.
3. **Eventos que publica:**
   - `ReviewCreated` (aviso al creador);
   - `PlanRatingChanged`, con plan, media y número (lo escucha `planes`);
   - `ContentModerated` (aviso al autor);
   - `ReportResolved` (aviso a quien denunció);
   - `StopNoticeCreated` (aviso al creador).
4. **Eventos que escucha:**
   - `AccountDeleted` (§2.7);
   - el borrado de un plan, que borra sus reseñas y sus fotos.
5. **Rutas:**
   - `/v1/planes/{planId}/resenas`: leer sin sesión y escribir con sesión;
   - `/v1/resenas/{id}`: editar y borrar;
   - `/v1/denuncias`;
   - `/v1/creadores-ocultos`;
   - `/v1/revision/denuncias`: la bandeja, detrás de `ReviewerCheck` y con 404 a quien no es revisora, como el resto de `/v1/revision/*`.

### 6.3 Cambios en `planes`

- `plans`:
  - el estado `removed` (retirado por moderación). Solo vuelve con una versión aprobada;
  - la insignia (`verified`, con quién la dio y cuándo);
  - la copia de la nota (`ratingAvg` y `ratingCount`), que se actualiza al escuchar `PlanRatingChanged`.
- `plan_versions`: si se pidió la insignia en esa versión.
- La revisión gana la decisión de la insignia con su motivo, y las pruebas de §2.4.2 calculadas con `PlanMedia` y la versión.
- La búsqueda:
  - el orden «Mejor valorados»: primero los planes con al menos 3 reseñas, por media y luego por número; después el resto, por usos [decisión de Claude: así una sola reseña de 5 no gana a 40 de 4,8];
  - los filtros «Solo Plan probado» y «Valoración de 4,5 o más»;
  - excluir los creadores ocultos de quien busca, que la ruta recibe de `comunidad` por un puerto.
- El autor de un plan público lleva el enlace a su página de perfil: su `username` solo si tiene «Perfil público» encendido y, si no, su `profileId` para `/v1/creadores/{profileId}` (§4: nunca el `@usuario` de quien no lo encendió).
- `plan_uses` se limpia al borrar un viaje (tarea de deuda, §2.1). El contador `uses` («viajeros») no baja: cuenta viajes que usaron el plan alguna vez [decisión de Claude].
- Eventos nuevos: `BadgeGranted` y `BadgeDenied` (avisos). Expone las acciones que usa `ModerationTargets`.

### 6.4 Cambios en `perfil`, `guardados`, `medios` y `notificaciones`

- **`perfil`:**
  - `GET /v1/perfil/{username}` sigue la regla de §2.3.1 y deja de devolver los contadores a 0;
  - una ruta para el creador de un plan sin perfil público, sin `@usuario` en la URL [decisión de Claude: `/v1/creadores/{profileId}`, que solo responde si tiene planes publicados];
  - los números y «Dónde ha estado» llegan por un puerto desde `planes` y `comunidad`.
- **`guardados`:**
  - la visibilidad `public` en `lists`;
  - una ruta pública de una lista y las listas públicas de un perfil;
  - pasa a «Solo yo» las listas públicas de quien apaga el perfil público, al escuchar ese cambio.
- **`medios`:**
  - `placedBy` en `photos` (`gps`, `time` o `manual`), que manda la app al subir;
  - copiar a claves de la reseña (`reviews/<reviewId>/...`) y servirlas sin sesión mientras la reseña sea visible.
- **`notificaciones`:**
  - los tipos nuevos de §2.2.8, §2.4, §2.5.8 y el de «¿Qué tal fue?»;
  - consulta `salesAndReviews` para los de reseñas.

### 6.5 La app

- **Pantallas nuevas, fieles a sus bocetos:** Valorar, Reseñas, Perfil público, Qué es «Plan probado», Denunciar, Denuncia enviada, la bandeja de moderación (sin boceto: usa las piezas de «Revisar planes») y «Creadores ocultos» en Privacidad.
- **La pregunta de personas y el difuminado:**
  - hoy viven en `features/planes/publish/` (`PeopleSheet.tsx` y `BlurScreen.tsx`), atados al borrador;
  - se sacan a `features/medios` (o a `@app/ui` lo que sea visual) para usarlos en planes y en reseñas, sin cambiar lo que ve el usuario.
- **Los huecos que la 6a dejó comentados se rellenan:**
  - `PlanScreen.tsx:43`;
  - `DiscoverScreen.tsx:42`;
  - `FiltersScreen.tsx:24`;
  - `SearchScreen.tsx:41`;
  - `StopCardScreen.tsx:47` («Avisar de un cambio»);
  - `PlanViewerScreen.tsx:13` («Denunciar foto»; «Compartir» sigue fuera);
  - `publish/DetailsScreen.tsx:60`;
  - `publish/ReviewScreen.tsx:37`.
- **Al subir una foto,** la app manda `placedBy` según cómo propuso la parada.
- **Sin cuenta,** Reseñas, Perfil público y las listas públicas se ven. Escribir, valorar, denunciar y ocultar llevan al boceto 103.

## 7. Criterios de aceptación

1. **Deuda:** los puntos de §2.1 están resueltos con su test o apuntados con su motivo, y el CI sigue en verde.
2. **Reseñar con foto:**
   - una persona del grupo de un viaje que usó el plan de Lisboa, con el viaje ya empezado, reseña con 4 estrellas, dos etiquetas, texto y una foto marcada con personas y difuminada;
   - la reseña sale en la ficha y en Reseñas, y la foto sale difuminada;
   - la nota de la tarjeta en Descubrir y la del perfil del creador cambian.
3. **Quién no reseña:**
   - con el mismo viaje sin empezar, «Escribir reseña» no sale y la API responde 403;
   - tampoco reseñan quien solo usó «Añadir a mi día», el rol «Solo ver», una ficha sin cuenta ni el autor; «Solo gastos» sí;
   - borrar después el viaje no borra la reseña;
   - una reseña ocultada y borrada por su autor no deja escribir otra en ese plan;
   - una segunda reseña de la misma persona en el mismo plan se rechaza.
4. **Editar y borrar:** editar la reseña la marca «editada»; borrarla recalcula la nota.
5. **«¿Qué tal fue?»:** al día siguiente del último día del viaje llega el aviso dentro de la app y abre Valorar con el plan y las fechas del viaje.
6. **«Mejor valorados» y filtros:** el orden respeta la regla de las 3 reseñas, y los filtros «Solo Plan probado» y «4,5 o más» dejan solo lo que deben.
7. **Perfil público:**
   - un creador con «Perfil público» apagado tiene página con nombre, planes y números, sin ciudad, bio ni `@usuario`;
   - al encenderlo salen esos datos y sus listas públicas;
   - un perfil sin planes y sin perfil público da 404;
   - se ve sin cuenta.
8. **«Plan probado»:**
   - un plan enviado con la insignia pedida enseña a la revisora las pruebas por parada y por día;
   - la revisora aprueba el plan y concede la insignia; sale en la tarjeta, la ficha y el perfil, y el boceto 34 se abre al tocarla;
   - otra versión del mismo plan la conserva;
   - otro plan con la insignia negada se publica igual y su autor recibe el motivo.
9. **Fotos subidas en la 6b:** guardan cómo se colocaron y no guardan coordenadas, comprobado en la base de datos.
10. **Denunciar y moderar:**
    - una persona denuncia una reseña y otra persona la misma reseña; la bandeja muestra una fila con 2 denuncias;
    - la revisora la oculta con un motivo; la reseña deja de verse, su autor recibe el aviso y las dos denunciantes reciben «Hemos revisado tu denuncia»;
    - el autor de la reseña no ve quién denunció, ni en la app ni en la API.
11. **Retirar un plan:** un plan denunciado y retirado desaparece de Descubrir, Buscar y el perfil; su autor no puede volver a mostrarlo; quien lo guardó lo ve con el aviso; con una versión nueva aprobada vuelve.
12. **Retirar una foto o quitar la insignia:** una foto de plan denunciada se quita del plan, y desde la bandeja se quita la insignia de un plan.
13. **«Dejar de ver planes de X»:** quita sus planes de mi Descubrir y de mi Buscar y sus reseñas de mi vista, y se deshace desde «Creadores ocultos».
14. **«Avisar de un cambio»:** en una parada lo manda quien usó el plan, y llega al creador.
15. **Listas públicas:**
    - una lista pública se ve en el perfil y por su enlace sin cuenta, sin los planes no publicados;
    - al apagar el perfil público pasa a «Solo yo».
16. **Borrar la cuenta:**
    - se borran sus reseñas, sus fotos y sus denuncias, y la nota de los planes afectados se recalcula;
    - una foto suya copiada en el plan publicado de otra persona del grupo desaparece del plan, también de R2; el plan sigue publicado y su creador recibe el aviso.
17. **Sin cuenta:** valorar, denunciar u ocultar lleva a crear cuenta, y la API responde 401.
18. **Prueba visual:** las pantallas nuevas se comparan con sus bocetos (`comparar`) y se prueban en el iPhone.

## 8. Preguntas abiertas

Ninguna. La que dejó la 6a (las fotos de una cuenta borrada en planes de otras personas) la decidió el usuario el 2026-12-30 (§2.7.2).

## 9. Cambio al spec de arquitectura

- §9, fila 6b:
  - pasa a apuntar a este documento;
  - las listas públicas son de `guardados`, el perfil público de `perfil` y «Plan probado» de `planes`;
  - «Seguir» queda fuera hasta que haya avisos push.
- §7, tabla de módulos: `comunidad` añade los creadores ocultos y los avisos de cambio de una parada.
- §9, fila 9 (venta de planes): requisito nuevo, decidido por el usuario el 2026-12-30. Quien compra un plan se queda con una copia fija de la versión que pagó, fotos incluidas, aunque después el creador borre el plan, quite fotos o borre su cuenta.

## 10. Lo que queda al constructor (el plan)

- Orden de las tareas y cuáles van en paralelo, con la deuda primero.
- Forma exacta de las tablas, los índices y la paginación de reseñas, bandeja y listas.
- Cómo se cuenta «el viaje ya empezó» y «al día siguiente del último día» con la zona horaria del destino, y quién lanza el aviso «¿Qué tal fue?» (al abrir la app o con un cron del Worker, si sigue siendo gratis).
- El cálculo exacto de las pruebas de «Plan probado», y los textos de la revisora.
- Los límites exactos de escrituras por perfil.
- Dónde quedan exactamente la pregunta de personas y el difuminado al sacarlos de `features/planes/publish/`.
- Textos exactos que los bocetos no dan, en `es.json`.
