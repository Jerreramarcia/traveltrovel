# Fase 6a · Marketplace de planes gratis, con fotos y vídeos: diseño

- Fecha: 2026-12-24
- Deriva de `docs/superpowers/specs/2026-12-19-traveltrovel-arquitectura-design.md` (§7, §9 fila 6 y §10) y de `docs/superpowers/specs/2026-12-23-fase-5-cartera-fotos-sin-conexion-design.md`. Esos documentos siguen siendo la fuente de verdad. Este solo fija las decisiones abiertas de la fase 6a.
- Decisiones del usuario (2026-12-24):
  - la beta cerrada se aplaza: se sigue sin gastar;
  - la fase 6 se parte en **6a** (este documento: publicar, revisar, descubrir, buscar, guardar y usar planes gratis) y **6b** (comunidad: reseñas y valoraciones, perfil público, denuncias, «Plan probado», listas públicas);
  - **las fotos y los vídeos entran en la 6a**: los de los planes, el itinerario con fotos, el diario del viaje y elegir qué se publica (bocetos nuevos del 2026-12-24);
  - las fotos de un plan son opcionales y se pueden usar las de cualquier persona del grupo;
  - no se detectan personas: el autor marca qué fotos las tienen y la app le da una herramienta para **difuminar donde toque** (enfoque C con herramienta);
  - un plan publicado es **una copia** del viaje en el momento de publicar (enfoque A);
  - la revisión la hace el usuario desde **una pantalla de la app** que solo ven las cuentas revisoras (enfoque A);
  - la fase empieza con una tarea de deuda de la fase 5.
- Bocetos de la 6a:
  - 5 (Descubrir), 99 (Plan gratis), 100 (Plan gratis sin cuenta), 102 (Plan guardado), 103 (Cuenta para guardar), 104 (Plan gratis en un viaje);
  - 36 (Buscar), 138 (Filtros), 41 (Sin resultados);
  - 35 (Guardados: planes), 121 (Guardados: listas), 140 (Nueva lista);
  - 8 (Publicar 1: elegir viaje), 105 (Publicar 2 gratis: detalles), 10 (Publicar 3: paradas y consejos), 136 y 137 (fotos de las paradas), 11 (Publicar 4: revisar y publicar), 80 (Enviado a revisión);
  - 59 (Mis planes publicados), 60 (Plan rechazado), 95 (Corregir plan), 38 (Revisar plan: solo publicar una versión nueva), 63 (Normas de la comunidad);
  - fotos y vídeos: `GaleriaPlan` y `GaleriaGratis` (galería del plan), `GaleriaLugar` (álbum de una parada), `VisorFoto`, `Main` (tarjeta de parada), `EditarMedia` y `EditarMediaParada` (fotos y vídeos del creador), y los cambios en `Plan`, `PlanGratis`, `PlanGratisInvitado`, `Timeline` y `Publicar3`;
  - itinerario y diario: `TimelineFotos` (146, itinerario con fotos), `DiarioViaje` (148), `AnadirRecuerdo` (149) y los cambios en `Timeline` (Compacto / Con fotos), `Plan` («Ver con fotos») y `FichaViaje` (fila «Diario del viaje»);
  - elegir qué se publica: `ElegirFotosPublicar` (150), `FotoConPersonas` (151) y los cambios en `EditarMediaParada` y `Publicar2` (las fotos son privadas hasta elegirlas).
  - De pago, no se hacen: `GaleriaPrevia` (galería de muestra antes de comprar) y `PlanVistaPrevia` (147, día 1 antes de comprar). `Hoy` no se toca: el usuario no ha publicado sus cambios.

  Están en `disenos/*.dc.html`, sin seguimiento en git. Sus datos son orientativos. El aspecto visual sí se sigue. Lo que en ellos es de otra fase no se pinta (§3).

## 1. Qué es y por qué

Hoy la pestaña Descubrir dice «Muy pronto» y Guardados está vacía. En esta fase la app pasa a tener un **catálogo de planes gratis**:

- cualquiera, también sin cuenta, descubre y busca planes y lee su itinerario;
- con cuenta, guarda planes y lugares, los ordena en listas y mete un plan en uno de sus viajes;
- quien ha hecho un viaje lo convierte en un plan y lo publica; antes de salir, una persona lo revisa;
- los planes, los viajes y su diario se ven **con fotos y vídeos** de cada parada;
- la app sale con **seis planes de partida** (Kioto, Roma, Lisboa, Nueva York, Ciudad de México y Marrakech) para que haya contenido desde el primer día.

Lo que más le importa al usuario es que los planes sean **atractivos**: lo imprescindible y también los rincones poco conocidos, excursiones cercanas en transporte público y días completos hasta la noche. El catálogo tiene que lucir ese contenido.

## 2. Objetivos

1. **Deuda de la fase 5** (primera tarea). De más a menos importante:
   - lo que nota el usuario:
     - los botones que siguen activos sin red pasan a desactivados con su motivo: Editar reserva, Colocar y Borrar fotos, editar parada, Archivar y Eliminar viaje, y el mapa;
     - reintentar crear una reserva, un fichero o una foto que ya llegó (409 `ID_CONFLICT` con el mismo contenido) cuenta como hecho;
     - la cola sin red no se queda parada: un 429 en una sincronización lanzada desde `useChange` programa la reanudación, y un 5xx con red lanza la sincronización;
     - al cerrar sesión se vacía la caché de imágenes del sistema;
   - limpieza:
     - un borrado en R2 que falla se reintenta o queda apuntado para un barrido;
     - se borran los datos guardados en el móvil de una cuenta caducada que no vuelve;
     - las reservas privadas de quien sale al deshacer una ficha ocupada (`undoGuestClaim`) se borran como en `MemberLeft`;
   - código: partir `BookingFormScreen` (unas 600 líneas), los números sueltos pasan a tokens y se añaden los tests que faltan (borrado en dos pasos, abrir un PDF, brillo en Android).

   La lista completa está en el cuerpo de la PR #17 («Pendientes aplazados») y en `docs/fases/fase-5-checklist.md`. Lo que no quepa en la tarea queda apuntado.

2. **Descubrir** (boceto 5), con la cabecera que ya tiene:
   - un buscador que lleva a Buscar;
   - las categorías como fichas: Todos, Escapadas, Gastronomía, Naturaleza, Cultura, A pie y Familia [decisión de Claude: las del esquema de los planes de partida; «Gratis» no se pinta porque en la 6a todos lo son];
   - «Planes destacados» (los que marca la revisión como destacados) y una fila por categoría;
   - cada tarjeta: título, autor, días, «N viajeros» (cuántas veces se ha usado en un viaje) y «Gratis».

3. **Buscar** (bocetos 36, 138 y 41):
   - por texto, sobre título, ciudad, país, resumen y nombres de las paradas, sin distinguir mayúsculas ni tildes;
   - filtros: duración (1 día, 2 días, 3 días, 4 o más) y estilo (las categorías). Los de precio, «Plan probado», valoración y «Encaja con mis fechas» son de otras fases y no se pintan;
   - orden: por relevancia al buscar texto y, sin texto, los más usados primero [decisión de Claude: «Mejor valorados» necesita las reseñas de la 6b];
   - sin resultados, el boceto 41: «Quitar filtros» y «Crear mi propio itinerario» (lleva a crear un viaje).

4. **Ficha de un plan gratis** (bocetos 99 y 100):
   - fotos del plan arriba («1 / N»), o una portada sin foto con la ciudad si no tiene (los planes de partida no llevan fotos);
   - título, autor, días, paradas y nivel de precio (€, €€, €€€; «gratis»);
   - resumen, para quién es, ritmo, mejor época y presupuesto por día si lo hay;
   - «Qué incluye» del boceto, solo con lo que es verdad en la 6a: itinerario completo con horarios y mapa, uso sin conexión una vez guardado;
   - consejos generales del plan;
   - el itinerario por días: título del día, la excursión del día si la hay (destino, transporte y minutos de ida), y cada parada con hora, duración, tipo, barrio, nivel de precio, «qué hacer», consejo del autor y el traslado a la siguiente (modo y minutos);
   - las paradas que son **rincones** llevan una etiqueta «Rincón» [decisión de Claude: el boceto no la tiene, pero es lo que hace atractivos los planes; mismo estilo que las demás etiquetas];
   - un mapa con las paradas del día;
   - «Fotos y vídeos · Ver todo» lleva a la galería del plan (`GaleriaPlan` / `GaleriaGratis`: por día, por lugar y vídeos); cada parada abre su tarjeta (`Main`) con su álbum, horario, duración, precio, consejo del autor y cómo llegar, y desde ella el álbum de la parada (`GaleriaLugar`) y el visor (`VisorFoto`, con «Foto de <autor del plan> · <mes>»; «Denunciar foto» es de la 6b);
   - «Ver con fotos» abre el itinerario con fotos (§2.13);
   - en la tarjeta de parada, «Añadir a mi día» copia esa parada a un día de uno de mis viajes [decisión de Claude]; «Reservar» y el aviso de afiliación son de la fase 8;
   - acciones: «Guardar en mis planes» (principal) y «Añadir a un viaje»;
   - sin cuenta (boceto 100): aviso «Estás explorando sin cuenta. Puedes leer los planes gratis.» y la acción principal es «Crear cuenta para guardarlo»; guardar, añadir a un viaje o guardar un lugar llevan al boceto 103.
   - Reseñas, valoración, «Plan probado», «Denunciar este plan» y «Ver qué cambia en un plan de pago» no se pintan (6b y fase 9).

5. **Explorar sin cuenta**:
   - en Entrar aparece «Explorar planes sin cuenta» [decisión de Claude: hoy la app sin sesión va a Entrar; es el sitio natural];
   - sin cuenta se ve Descubrir, Buscar, la ficha y la galería, con una barra que solo tiene Descubrir y «Entrar» [decisión de Claude];
   - la API sirve los planes publicados sin sesión, con límite por IP.

6. **Guardar** (bocetos 102, 35, 121 y 140):
   - «Guardar en mis planes» guarda el plan y enseña el boceto 102. Un plan guardado se ve **sin conexión**: su ficha se descarga por adelantado como los viajes de la fase 5;
   - se guarda también un **lugar** suelto: el botón de guardar de cada parada de un plan;
   - Guardados tiene tres pestañas: Planes, Lugares y Listas;
   - una lista tiene nombre, portada automática (la foto o la portada del primer elemento) y quién la ve:
     - «Solo yo»;
     - «Con mi grupo de viaje»: se elige un viaje y su grupo la ve y puede añadir y quitar planes y lugares;
     - «Pública en mi perfil» es de la 6b y no se pinta;
   - un plan o un lugar puede estar en varias listas;
   - un plan guardado sigue al plan: cuando se aprueba una versión nueva, quien lo guardó ve la nueva y su copia sin red se actualiza en la siguiente descarga [decisión de Claude: es gratis y la versión nueva corrige cosas].

7. **Añadir un plan a un viaje** (boceto 104):
   - se elige el viaje (de los que puedo editar: organizador o viajero) o «Nuevo viaje a <ciudad>», que pide la fecha de llegada (como el campo «Llegada» del boceto 43) y crea el viaje con el destino y la zona horaria del plan y tantos días como el plan [decisión de Claude];
   - se elige el **día de empezar** y se copian los días del plan en días seguidos del viaje, desde ese día [decisión de Claude: el boceto dice que un plan gratis se añade tal cual, sin ajuste a fechas];
   - las paradas se añaden detrás de las que ya tenga cada día, con su hora, duración, lugar y coordenadas, el traslado a la siguiente y, en las notas, «qué hacer» y el consejo;
   - solo se ofrecen los días de empezar en los que el plan cabe entero en el viaje; si no cabe en ninguno, se explica y se ofrece el viaje nuevo;
   - si el destino del viaje no parece el del plan, se avisa como en el boceto («Este plan es de Kioto: no encaja con ese destino») pero se puede seguir [decisión de Claude: comparar destinos es aproximado];
   - lo que queda en el viaje es una copia: si el plan cambia después, el viaje no cambia. Cada parada copiada guarda de qué plan, versión y parada sale, para enseñar sus fotos y vídeos en el itinerario con fotos, y la ficha del viaje enseña «<plan> · Plan de <autor>»;
   - cada uso suma uno a «N viajeros» del plan (una vez por viaje).

8. **Publicar un plan** (bocetos 8, 105, 10, 136, 137, 11 y 80):
   - **Paso 1, elegir viaje**: los viajes que organizo con al menos una parada. Un viaje da como mucho un plan: si ya tiene uno, el paso 1 lo ofrece como «Editar el plan» [decisión de Claude]. «¿Un viaje de hace tiempo?» lleva a crear un viaje. El aviso de datos fiscales y cobros es de la fase 8 y no se pinta. Se mantiene el texto «Nunca publicamos localizadores ni datos personales de tus reservas.»: la 6a no usa la Cartera;
   - **Paso 2, detalles** (boceto 105 sin los precios de pago, con el aviso de `Publicar2`: «Tus fotos no se publican hasta que las elijas»): título, resumen, para quién es, categorías, ritmo, mejor época y consejos generales. El precio es «Gratis» con el texto del boceto. «Mostrar mi gasto real como presupuesto» calcula el gasto por persona y día con los gastos del viaje [decisión de Claude: está en el boceto y se calcula con lo que ya hay]. «Solicitar la insignia Plan probado» es de la 6b y no se pinta;
   - **Paso 3, paradas y consejos** (bocetos 10, 136 y 137): el borrador sale de las paradas del viaje. Por parada se revisa el tipo, el barrio, el nivel de precio, «qué hacer», el consejo y si es un rincón, y se ordenan o se quitan. Cada parada tiene su álbum: las fotos del viaje colocadas en esa parada, de cualquier persona del grupo, más las que añada de la galería: hasta 12 fotos y 1 vídeo de 30 s por parada (`EditarMediaParada`). Se eligen en `ElegirFotosPublicar` (§2.12). **Las fotos y el vídeo son opcionales**: una parada sin foto se publica igual (decisión del usuario, 2026-12-24);
   - **Paso 4, revisar y publicar**: vista previa como la ven los viajeros, avisos (paradas sin consejo), la casilla «Confirmo que he estado en estos lugares y que las fotos son mías o de mi grupo de viaje, con su permiso.» [texto adaptado por Claude a la decisión del usuario de usar las fotos del grupo] y «Publicar plan», que lo envía a revisión (boceto 80). «Guardar como borrador» guarda sin enviar. La casilla de los enlaces de afiliado es de la fase 8 y no se pinta;
   - el borrador se guarda en el servidor según se avanza y se puede retomar. Es una copia del viaje desde que se crea: cambiar o borrar el viaje después no lo cambia; «Volver a cargar desde el viaje» rehace el paso 3 con el viaje actual si el autor lo pide [decisión de Claude];
   - se pueden usar las fotos del viaje que subió **cualquier persona del grupo** (decisión del usuario, 2026-12-24). Las fotos «de la galería» se suben al álbum del viaje en esa parada con la subida de la fase 5. En el plan no aparece quién hizo cada foto: el plan es del autor [decisión de Claude, por el antiobjetivo de no publicar nombres del grupo];
   - la casilla vive en el caso de uso de enviar a revisión, no en el modelo: los planes de partida se cargan por script.

9. **Mis planes publicados** (bocetos 59, 60, 95 y 38), desde Perfil:
   - cada plan con su estado: borrador (con el paso en que se quedó), en revisión, publicado, rechazado u oculto;
   - **rechazado** (boceto 60): lo que hay que corregir, que marcó la revisión, y «Corregir y reenviar» (boceto 95);
   - **publicado**: «Ocultar» lo quita de Descubrir y Buscar; quien lo guardó sigue viéndolo con un aviso de que el autor lo retiró [decisión de Claude]. Se puede volver a mostrar;
   - **versión nueva** (boceto 38, sin los avisos de visitantes, que son de la 6b): editar un plan publicado crea un borrador de la versión siguiente; la publicada sigue a la vista hasta que la revisión apruebe la nueva;
   - «Normas de la comunidad» (boceto 63) se enlaza desde el paso 4 y desde un rechazo.

10. **Revisión** (enfoque A del usuario):
    - en Perfil, «Revisar planes» solo para las cuentas revisoras;
    - la cola de planes enviados, el más antiguo primero; se abre como lo verá el viajero, con sus fotos;
    - «Aprobar» lo publica; «Rechazar» pide marcar qué hay que corregir: motivos de la lista (faltan precios, fotos que no parecen suyas, datos personales, contenido copiado, contenido ofensivo, otro) con las paradas o fotos afectadas y una nota libre;
    - «Destacar» o quitar de destacados un plan publicado;
    - el autor recibe un aviso dentro de la app al aprobarse o rechazarse;
    - las cuentas revisoras se dan con un script, nunca desde la app;
    - un revisor puede revisar sus propios planes [decisión de Claude: hoy el único revisor es el usuario].

11. **Planes de partida**:
    - la rama `contenido-planes` (`contenido/planes/`: los seis JSON, `plan.schema.json`, `validar.mjs` y `LEEME.md`) entra en el repositorio y su validador corre en el CI;
    - un script los carga como planes publicados de **autoría de la app** (el autor se ve con el nombre de la app, que sale de la constante de configuración, no escrito a mano) y destacados; volver a cargarlos actualiza, no duplica;
    - se cargan en staging durante la fase y en producción al publicar la versión, con el sí del usuario;
    - antes de cargarlos en producción se confirma el dato del cierre de Teotihuacán del plan de Ciudad de México.

12. **Fotos y vídeos de los planes; elegir qué se publica** (`EditarMedia`, `EditarMediaParada`, `ElegirFotosPublicar` y `FotoConPersonas`):
    - las fotos y vídeos del viaje son **privados**: solo se publica lo que el autor elige, parada a parada;
    - `ElegirFotosPublicar`: las fotos de la parada con los filtros Todas, Elegidas, Sin elegir y Personas, y «Publicar N fotos». El texto «Quitamos la ubicación exacta y los datos de cada foto antes de publicarla» es verdad: las fotos ya se suben sin metadatos (fase 5);
    - **personas**: la app no las detecta. El autor marca cada foto elegida que tiene personas (por eso el filtro Personas cuenta las marcadas) y `FotoConPersonas` le da tres opciones: «Difuminar caras» (recomendado), «No publicar esta foto» o «Publicar tal cual: tengo permiso de las personas que salen» (decisión del usuario);
    - **difuminar**: una herramienta en la que el autor toca o arrastra sobre la foto y la app difumina esas zonas, con deshacer y vista previa; el resultado es una foto nueva del plan, y la del viaje no cambia [decisión de Claude: hecho en el móvil con `@shopify/react-native-skia`, que va en Expo Go; el plan lo confirma con una prueba];
    - **vídeo**: uno por parada, de 30 s como mucho, elegido de la galería. **Se baja a 720p** para que pese menos (petición del usuario, 2026-12-24): en iPhone, al elegirlo, con `videoExportPreset: H264_1280x720` de `expo-image-picker`, que funciona en Expo Go (un 4K de 30 s queda en unos 15–25 MB). En Android ese ajuste no existe y en Expo Go no hay forma de recodificar: se sube tal cual con un tope de 50 MB (por debajo del límite de 100 MB del cuerpo de una petición en Workers) y, si pesa más, se pide uno más corto o de menos calidad. Bajarlo a 720p también en Android queda para cuando haya app propia (beta) [decisión de Claude]. Recodificar en el servidor no es posible gratis: Workers no puede y las transformaciones de vídeo de Cloudflare necesitan un dominio propio. Lleva una portada sacada en el móvil (`expo-video-thumbnails`) y se reproduce con `expo-video`. Un vídeo con personas no se difumina: el autor confirma que tiene permiso o no lo publica [decisión de Claude];
    - **ningún vídeo publicado conserva la ubicación**: los vídeos de los móviles guardan la ubicación en sus metadatos; el servidor la quita o rechaza el vídeo, con un test por cada formato (MP4 y MOV) y la comprobación en el móvil [decisión de Claude: es el mismo antiobjetivo que las fotos de la fase 5].

13. **Itinerario con fotos** (`TimelineFotos` y los cambios en `Timeline` y `Plan`):
    - el plan del viaje tiene un conmutador **Compacto / Con fotos**; «Con fotos» pinta cada parada con sus fotos y vídeos en un carrusel («1 / N»), su duración y precio, el consejo y el traslado a la siguiente, y en la cabecera del día cuántas paradas, fotos y vídeos tiene;
    - las fotos de una parada son las del diario del viaje en esa parada y, si sale de un plan, las del plan;
    - la ficha de un plan tiene «Ver con fotos» con la misma vista, para el plan;
    - la reserva del día y el presupuesto del día del boceto se pintan si existen (la reserva sale de la Cartera de la fase 5).

14. **Diario del viaje y Añadir recuerdo** (`DiarioViaje`, `AnadirRecuerdo` y la fila de `FichaViaje`):
    - el diario son las fotos y vídeos del grupo colocados en su parada y por días, con quién lo subió y a qué hora: amplía el álbum de la fase 5;
    - un **recuerdo** es una o varias fotos o un vídeo con una nota opcional. Se hace la foto con la cámara o se elige de la galería; la parada se propone sola por la hora y la ubicación, como en la fase 5, y se puede cambiar;
    - «Compartir con los N viajeros» decide si lo ve el grupo o solo yo [decisión de Claude: así lo dice el interruptor del boceto];
    - la ficha del viaje tiene la fila «Diario del viaje · N fotos y M vídeos del grupo»;
    - lo que se subió en la fase 5 aparece en el diario como recuerdos sin nota.

## 3. No objetivos de la fase 6a

- Reseñas, valoraciones y «Mejor valorados»; perfil público del creador; denunciar un plan o una foto; avisos de visitantes sobre una parada; listas públicas; «Plan probado». Son de la 6b.
- Detectar personas o caras automáticamente (cuando haya app propia, en la beta, se puede detectar caras en el móvil).
- Editar o recortar vídeos, y difuminar personas en un vídeo.
- La galería de muestra y el día 1 antes de comprar (fase 9); los cambios de Hoy.
- Precios, comprar, comisiones, datos fiscales, enlaces de afiliado, ajuste a tus fechas y avisos de versión a compradores (fases 8 y 9). La comparación gratis o de pago (boceto 101) es de la fase 9.
- «¿A dónde vas? Planifica tu viaje por presupuesto», el calendario de fechas (boceto 139) y «Encaja con mis fechas» (fase 7).
- Recomendaciones personalizadas.
- Seguir a creadores o listas.

## 4. Antiobjetivos

- Que un cambio del autor en su viaje aparezca en un plan publicado sin pasar revisión.
- Que salga en un plan un localizador, un dato de una reserva, un gasto concreto o el nombre de otra persona del grupo.
- Que un plan use fotos que no sean del viaje de origen o subidas por su autor.
- Que se publique una foto o un vídeo que el autor no eligió, o un vídeo con la ubicación en sus metadatos.
- Que un recuerdo «solo para mí» lo vea otra persona del viaje.
- Que el módulo `planes` lea las tablas de `viajes`, `medios`, `gastos` o `grupo`.
- Que una persona sin cuenta pueda escribir algo.
- Que el catálogo se vea vacío o con datos de relleno.

## 5. Restricciones

- Coste cero: Postgres para buscar, R2 para las fotos, sin servicios nuevos.
- Funciona en Expo Go.
- Mismas reglas de módulos, contratos y tests que las fases anteriores, incluidos los tests de integración con la API compuesta como en producción (`createApp`, repos Drizzle, `createDb` con `max: 1`).
- Textos en español de España; los de los planes de partida ya lo están.
- Los textos que escriben los autores tienen longitud máxima y se tratan como texto plano.

## 6. Cómo se construye

### 6.1 Enfoques considerados

**Qué es un plan publicado** (elegido por el usuario):
1. **Una copia del viaje al publicar, con versiones** (elegido). El plan guarda sus propios días y paradas. Editar crea una versión nueva que pasa revisión. Quien lo usa recibe su copia.
2. Un plan que apunta al viaje en vivo. Descartado: cada cambio del autor saldría sin revisión y borrar el viaje rompería el plan.

**Dónde se revisa** (elegido por el usuario):
1. **Pantalla dentro de la app solo para revisores** (elegido). Coste cero y reutiliza la ficha.
2. Una web aparte. Descartado: otra web con su propio inicio de sesión.
3. A mano en la base de datos. Descartado: incómodo y fácil de equivocarse.

**Buscar:**
1. **Postgres con búsqueda de texto** (`tsvector` en español con `unaccent`, más trigramas para la ciudad) detrás del puerto `SearchIndex` (elegido por Claude). Sobra para unos miles de planes.
2. Un servicio de búsqueda externo. Descartado por coste y porque no hace falta todavía.

### 6.2 Módulo `planes` (API, nuevo)

- Tablas en el esquema `planes`:
  - `plans`: id, autoría (`profile` con `author_profile_id`, o `app`), slug para los planes de partida, estado (`draft`, `in_review`, `published`, `rejected`, `hidden`), versión publicada, versión en curso, destacado, número de usos;
  - `plan_versions`: número, título, ciudad, país, zona horaria, días, resumen, para quién, categorías, ritmo, mejor época, presupuesto por día, consejos, fecha de comprobación, viaje de origen;
  - `plan_days` y `plan_stops` de cada versión, con los campos del esquema de `contenido/planes/plan.schema.json` (incluidos `rincon`, `queHacer`, `consejo`, `trasladoSiguiente` y la excursión del día). Las fuentes (`fuentes`) se guardan pero no se enseñan [decisión de Claude: son para comprobar, no para el viajero];
  - `plan_reviews`: decisión, motivos con sus paradas o fotos, nota, revisor y fecha;
  - `reviewers`: perfiles revisores;
  - `plan_uses`: plan y viaje, para contar una vez por viaje.
- Una versión aprobada no se cambia nunca.
- Puertos hacia otros módulos, por su API pública: `TripSource` (`viajes`: leer el itinerario de un viaje mío y crear viaje y paradas al usar un plan), `TripBudget` (`gastos`: gasto por persona y día), `PlanMedia` (`medios`), `TripMembers` (`grupo`, para saber si puedo editar un viaje).
- Eventos: `PlanApproved` y `PlanRejected` (avisos de `notificaciones`); escucha `AccountDeleted`.
- Al borrar la cuenta, sus planes se borran con sus fotos; las copias que otros metieron en sus viajes se quedan, porque ya son de esos viajes. «Descargar mis datos» incluye mis planes y mis guardados.

### 6.3 Módulo `guardados` (API, nuevo)

- Tablas en el esquema `guardados`: `saved_plans`, `saved_places` (con una copia del nombre, el tipo, el barrio y las coordenadas de la parada, y el plan del que sale), `lists` (nombre, visibilidad `private|trip`, viaje si es de grupo) y `list_items`.
- Una lista de grupo la ven y la editan los miembros del viaje, comprobado con `grupo`; si alguien sale del viaje, deja de verla.
- Escucha `AccountDeleted` y el borrado de un viaje (las listas de ese grupo pasan a ser de su creador, «Solo yo») [decisión de Claude].

### 6.4 Fotos, vídeos y diario (`medios`)

- Al enviar a revisión, las fotos elegidas se **copian** a claves propias del plan (`plans/<planId>/<versión>/...`): borrar la foto del viaje no rompe el plan.
- Solo se aceptan fotos del álbum del viaje de origen (de cualquier persona del grupo) o nuevas subidas por el autor con el mismo recorrido sin metadatos de la fase 5.
- Las fotos de un plan publicado se sirven sin sesión; las de un borrador o en revisión, solo a su autor y a los revisores.
- Borrar una versión no aprobada o un plan borra sus fotos.
- Una foto difuminada se sube como foto nueva del plan, con el mismo recorrido sin metadatos; la del viaje no cambia.
- **Vídeos**: `medios` acepta vídeo (MP4 y MOV, 30 s, 50 MB) con su portada JPEG, en el álbum del viaje y en el plan. Se sirven por la API con peticiones por rangos (`Range`), que R2 admite, para que el reproductor avance sin descargarlo entero. El límite de subidas por perfil de la fase 5 cuenta también los vídeos.
- **Recuerdos**: `medios` guarda el recuerdo (nota opcional, parada, día, visibilidad `group|private`, autor) y sus fotos o su vídeo. Las fotos de la fase 5 pasan a ser recuerdos sin nota, visibles para el grupo.
- **Espacio**: la capa gratuita de R2 es de 10 GB. El plan añade una alarma (por ejemplo, un aviso en los registros o en Sentry al pasar de 8 GB) [decisión de Claude: los vídeos llenan el espacio mucho antes que las fotos].

### 6.5 La app

- Descubrir, Buscar, la ficha, la galería y Guardados como en §2, con las piezas de `@app/ui` y fieles a sus bocetos.
- El asistente de publicar y Mis planes publicados desde Perfil; Revisar planes también desde Perfil, solo para revisores.
- Explorar sin cuenta: las pantallas públicas no van detrás de `SessionGuard`; las acciones que necesitan cuenta llevan al boceto 103.
- Los planes guardados entran en la descarga por adelantado de la fase 5 y se ven sin red. Descubrir y Buscar necesitan red y lo dicen como el resto de lo que la necesita.

## 7. Criterios de aceptación

1. Deuda: los puntos de §2.1 resueltos con su test o apuntados; el CI sigue en verde.
2. Sin cuenta se abre Descubrir, se busca «lisboa» y sale el plan de Lisboa, se lee su itinerario entero y al pulsar guardar se pide crear cuenta.
3. Descubrir muestra los seis planes de partida como destacados y por categoría, sin datos de relleno.
4. Buscar sin tildes ni mayúsculas encuentra por ciudad, por título y por el nombre de una parada; los filtros de duración y estilo funcionan, y sin resultados sale el boceto 41.
5. Un plan guardado y una lista «Solo yo» se ven en Guardados; con el móvil en modo avión y la app cerrada y vuelta a abrir, el plan guardado se abre entero.
6. Una lista de grupo la ve y la edita otra persona del viaje, y deja de verla al salir del viaje.
7. Un plan de 4 días añadido a un viaje desde el día 2 crea sus paradas en los días 2 a 5, detrás de las que había; «Nuevo viaje a <ciudad>» crea el viaje con los días del plan; «N viajeros» sube en uno.
8. Un viaje con fotos se publica en los cuatro pasos; una parada sin foto se publica igual; se puede usar una foto que subió otra persona del grupo; en la vista previa no aparece ningún localizador, gasto concreto ni nombre de otra persona.
9. El revisor ve el plan enviado, lo rechaza marcando una parada sin precio; el autor recibe el aviso, ve qué corregir, lo corrige y lo reenvía; el revisor lo aprueba y sale en Descubrir.
10. Editar un plan publicado crea una versión nueva; la anterior sigue a la vista hasta que se aprueba la nueva. Ocultar lo quita de Descubrir y Buscar, y quien lo guardó sigue viéndolo con el aviso.
11. Borrar la foto del viaje no rompe el plan publicado; borrar la cuenta del autor borra sus planes y sus fotos.
12. Se eligen fotos de una parada, se marca una con personas y se difumina una cara tocándola; en el plan publicado esa foto sale difuminada y en el diario del viaje sigue igual; una foto no elegida no se publica.
13. Un vídeo de 30 s grabado con un iPhone y otro con un Android se suben a una parada, se reproducen en la ficha y en el visor avanzando sin descargar entero, y ninguno conserva la ubicación en sus metadatos (comprobado descargándolos de R2).
14. El plan del viaje en «Con fotos» enseña las fotos del diario y, en un viaje hecho con un plan, también las del plan.
15. Se añade un recuerdo con la cámara y una nota; sale en el diario en su parada; uno «solo para mí» no lo ve otra persona del viaje (404).
16. Las pantallas nuevas se comparan con sus bocetos (`comparar`) y se prueban en el iPhone.

## 8. Cambio al spec de arquitectura

- §9: la fase 6 se parte en 6a (este documento, que incluye fotos y vídeos de planes y viajes, el itinerario con fotos y el diario) y 6b (reseñas y valoraciones, perfil público, denuncias y moderación de lo denunciado, «Plan probado», listas públicas). La beta cerrada se aplaza, sin fecha, por decisión del usuario.
- §10 fase 6: decidido. La revisión es una pantalla de la app para cuentas revisoras; la búsqueda es Postgres detrás de `SearchIndex`.

## 9. Lo que queda al constructor (el plan)

- Orden de las tareas y cuáles van en paralelo, con la deuda primero.
- Forma exacta de las tablas, los índices de búsqueda y la paginación.
- Cómo se calcula «no encaja con ese destino».
- Cómo se quita la ubicación de un vídeo (reescribir los átomos de metadatos o rechazarlo) y cómo se comprueba.
- La herramienta de difuminar: tamaño del pincel, fuerza del difuminado y cómo se guarda.
- El script de revisores y el de carga de los planes de partida.
- Textos exactos que los bocetos no dan, en `es.json`.
