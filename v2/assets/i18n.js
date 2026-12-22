/* i18n.js: Spanish for the patient app (UX plan 2.5, 2026-12-15).

   Claude wrote the Spanish. It shipped as a beta the same day and the user
   dropped the beta label that evening; a native speaker's review is still
   welcome, and fixes go in ES below.

   How it works: patient.js builds every view in English with h(). When the
   visitor picks Español (localStorage pp.lang = 'es'), this file translates
   the page's text nodes and its placeholder / aria-label / title attributes
   as they appear (a MutationObserver), by exact match against ES, then by
   the PATTERNS below for text with numbers or names in it. Anything with no
   entry stays in English: provider names, addresses, NUCC specialty names
   from the registry and anything the table does not hold yet. Text the
   visitor types is never touched (input values are not text nodes).

   Dual-exported for the test (scripts/test-i18n.mjs). */
(function (root) {
  'use strict';

  var ES = {
    // Header, account, sign-in
    'Appointments': 'Citas',
    'Your appointment requests': 'Sus solicitudes de cita',
    'Your account': 'Su cuenta',
    'Sign in': 'Iniciar sesión',
    'For providers': 'Para proveedores',
    'Do you run a practice?': '¿Tiene un consultorio?',
    'Sign out': 'Cerrar sesión',
    'Sign in to continue': 'Inicie sesión para continuar',
    'Sign in to see your account. Searching, details and phone numbers work without an account.': 'Inicie sesión para ver su cuenta. Puede buscar, ver detalles y números de teléfono sin una cuenta.',
    'New here?': '¿Es nuevo aquí?',
    'Create an account': 'Crear una cuenta',
    'Not now': 'Ahora no',
    'Close': 'Cerrar',
    'Cancel': 'Cancelar',
    'Edit': 'Editar',
    'Save changes': 'Guardar cambios',
    'Saved.': 'Guardado.',
    'Delete': 'Eliminar',
    'Hold to delete': 'Mantenga para eliminar',
    'Hold to cancel': 'Mantenga para cancelar',
    'Keep holding': 'Siga presionando',
    'Hold to delete: press and hold to confirm. Deletes this document and everything read from it. This cannot be undone.': 'Mantenga para eliminar: mantenga presionado para confirmar. Elimina este documento y todo lo que se leyó de él. No se puede deshacer.',
    'Press and hold. Deletes this document and everything read from it. This cannot be undone.': 'Mantenga presionado. Elimina este documento y todo lo que se leyó de él. No se puede deshacer.',
    'Deletes this document and everything read from it. This cannot be undone.': 'Elimina este documento y todo lo que se leyó de él. No se puede deshacer.',
    'Hold to cancel: press and hold to confirm. Cancels this appointment request.': 'Mantenga para cancelar: mantenga presionado para confirmar. Cancela esta solicitud de cita.',
    'Press and hold. Cancels this appointment request.': 'Mantenga presionado. Cancela esta solicitud de cita.',
    'Cancels this appointment request.': 'Cancela esta solicitud de cita.',
    'Try again': 'Intentar de nuevo',
    'Looking up…': 'Buscando…',
    'Could not reach the server.': 'No se pudo conectar con el servidor.',
    'That took too long.': 'Tardó demasiado.',
    'Your session timed out.': 'Su sesión expiró.',

    // Start screen and search
    'ProviderPulse: find care near you': 'ProviderPulse: encuentre atención médica cerca de usted',
    'Find care': 'Buscar atención',
    'Find a doctor or clinic by name': 'Buscar un médico o una clínica por nombre',
    'What do you need?': '¿Qué necesita?',
    'Near': 'Cerca de',
    'Distance': 'Distancia',
    'Insurance': 'Seguro médico',
    'Any insurance': 'Cualquier seguro',
    'Search': 'Buscar',
    'Edit search': 'Cambiar búsqueda',
    'Search by': 'Buscar por',
    'Specialty, condition or procedure': 'Especialidad, condición o procedimiento',
    'ZIP, address or my location': 'Código postal, dirección o ubicación',
    'ZIP code or address': 'Código postal o dirección',
    'Use my current location': 'Usar mi ubicación actual',
    'Your location': 'Su ubicación',
    'Doctor or clinic name, or NPI': 'Nombre del médico o la clínica, o NPI',
    'Name or NPI': 'Nombre o NPI',
    'Not sure who to see? Describe it and we\'ll pick the specialty': '¿No sabe a quién ver? Descríbalo y elegiremos la especialidad',
    'What kind of care do you need?': '¿Qué tipo de atención necesita?',
    'Pick a kind of care, or describe what you need in your own words. We show every match within your distance; verified practices can also call you back.': 'Elija un tipo de atención o describa lo que necesita con sus propias palabras. Mostramos todos los resultados dentro de la distancia elegida; las consultas verificadas también pueden devolverle la llamada.',
    'Pick a kind of care, or describe what you need in your own words. We show every match within your distance.': 'Elija un tipo de atención o describa lo que necesita con sus propias palabras. Mostramos todos los resultados dentro de la distancia elegida.',
    'Choose a specialty, or describe what you need.': 'Elija una especialidad o describa lo que necesita.',
    'Enter a ZIP code or an address, or use your location.': 'Escriba un código postal o una dirección, o use su ubicación.',
    'Enter your ZIP code or address, or use your location, then press Search.': 'Escriba su código postal o dirección, o use su ubicación, y luego presione Buscar.',
    'Or go straight to a doctor': 'O vaya directo a un médico',
    'Listings come from public CMS, Census and CDC data.': 'Los listados provienen de datos públicos de CMS, del Censo y de los CDC.',
    'Search specialties…': 'Buscar especialidades…',
    'Search specialties': 'Buscar especialidades',
    'All specialties': 'Todas las especialidades',
    'Search is unavailable right now. Please try again.': 'La búsqueda no está disponible en este momento. Intente de nuevo.',
    'Search is unavailable right now. Please try again, or try a smaller distance.': 'La búsqueda no está disponible en este momento. Intente de nuevo o con una distancia menor.',
    'Name search is unavailable right now. Please try again.': 'La búsqueda por nombre no está disponible en este momento. Intente de nuevo.',

    // Guided search (guided-search.js)
    'Help me search': 'Ayúdeme a buscar',
    'Skip this question': 'Omitir esta pregunta',
    'Back': 'Atrás',
    'Next': 'Siguiente',
    'or': 'o',
    'Use the search form instead': 'Usar el formulario de búsqueda',
    'Not sure': 'No sé',
    'We can help you pick': 'Le ayudamos a elegir',
    'Is this an emergency?': '¿Es una emergencia?',
    'If it is, call 911 now. Do not wait for search results.': 'Si lo es, llame al 911 ahora. No espere los resultados de la búsqueda.',
    'Do you need to talk to someone now?': '¿Necesita hablar con alguien ahora?',
    'Call or text 988, the Suicide & Crisis Lifeline. It is free, confidential and open 24 hours a day.': 'Llame al 988, la Línea de Prevención del Suicidio y Crisis, y oprima 2 para español. También puede enviar la palabra AYUDA en un mensaje de texto al 988. Es gratuita y confidencial, y atiende las 24 horas del día.',
    'If someone is in danger, call 911.': 'Si alguien está en peligro, llame al 911.',
    'Call 988': 'Llamar al 988',
    'Text 988': 'Enviar un mensaje al 988',
    'Call 911': 'Llamar al 911',
    'Continue my search': 'Continuar mi búsqueda',
    'Which of these is closest?': '¿Cuál de estas opciones se acerca más?',
    'Everything in this group': 'Todo lo de este grupo',
    'Start with primary care': 'Empiece con atención primaria',
    'A family doctor can refer you to a specialist if you need one.': 'Un médico de familia puede referirle a un especialista si lo necesita.',
    'Search for primary care': 'Buscar atención primaria',
    'Have an account? Sign in to describe what you need': '¿Tiene una cuenta? Inicie sesión para describir lo que necesita',
    'Where should we look?': '¿Dónde debemos buscar?',
    'ZIP code': 'Código postal',
    'Use my location': 'Usar mi ubicación',
    'Finding your location…': 'Buscando su ubicación…',
    'We could not get your location. Enter your ZIP code instead.': 'No pudimos obtener su ubicación. Escriba su código postal.',
    'Enter a 5-digit ZIP code.': 'Escriba un código postal de 5 dígitos.',
    'Do you have health insurance?': '¿Tiene seguro médico?',
    'My plan': 'Mi plan',
    'Choose your plan': 'Elija su plan',
    'The list of plans did not load. You can skip this question.': 'La lista de planes no se cargó. Puede omitir esta pregunta.',
    'Choose a plan, or pick one of the other answers.': 'Elija un plan o una de las otras respuestas.',
    'No insurance': 'Sin seguro',
    'How far can you travel?': '¿Qué tan lejos puede ir?',
    'Your answers': 'Sus respuestas',
    'Kind of care': 'Tipo de atención',
    'Edit kind of care': 'Cambiar el tipo de atención',
    'Edit where to look': 'Cambiar dónde buscar',
    'Edit insurance': 'Cambiar el seguro',
    'Edit distance': 'Cambiar la distancia',
    'We do not know what these practices charge. Ask about the cost when you call.': 'No sabemos cuánto cobran estas consultas. Pregunte por el costo cuando llame.',
    'Uninsured / self-pay': 'Sin seguro / pago propio',
    'Sees patients without insurance': 'Atiende a pacientes sin seguro',
    'Doesn\'t say if it sees patients without insurance, call to confirm': 'No indica si atiende sin seguro, llame para confirmar',

    // Care types (doors) and their lines
    'Doctors & clinics': 'Médicos y clínicas',
    'Family doctors and every specialty': 'Médicos de familia y todas las especialidades',
    'Urgent care': 'Atención de urgencia',
    'Walk-in care for things that can\'t wait': 'Atención sin cita para lo que no puede esperar',
    'Emergency rooms & hospitals': 'Salas de emergencia y hospitales',
    'In an emergency, call 911': 'En una emergencia, llame al 911',
    'In an emergency, call 911.': 'En una emergencia, llame al 911.',
    'Pharmacies': 'Farmacias',
    'Prescriptions, vaccines, refills': 'Recetas, vacunas, reabastecimientos',
    'Labs & imaging': 'Laboratorios e imágenes',
    'Blood tests, X-rays, MRI, mammograms': 'Análisis de sangre, radiografías, resonancias, mamografías',
    'Mental health & addiction': 'Salud mental y adicciones',
    'Counseling, psychiatry, recovery': 'Consejería, psiquiatría, recuperación',
    'Dental': 'Dental',
    'Dentists and dental clinics': 'Dentistas y clínicas dentales',
    'Therapy & rehab': 'Terapia y rehabilitación',
    'Physical, speech and occupational therapy': 'Terapia física, del habla y ocupacional',
    'Home & senior care': 'Cuidado en el hogar y para adultos mayores',
    'Home health, hospice, nursing homes': 'Salud en el hogar, hospicio, hogares de ancianos',
    'Medical equipment & supplies': 'Equipo y suministros médicos',
    'Wheelchairs, CPAP, oxygen, glasses': 'Sillas de ruedas, CPAP, oxígeno, anteojos',
    'Rides & transport': 'Transporte',
    'Rides to appointments, ambulances': 'Transporte a citas, ambulancias',
    'Community & support services': 'Servicios comunitarios y de apoyo',
    'Meals, case management, day programs': 'Comidas, manejo de casos, programas de día',
    'Surgery & procedure centers': 'Centros de cirugía y procedimientos',
    'Scheduled surgery and scopes': 'Cirugías programadas y endoscopias',
    'Free or low-cost care': 'Atención gratuita o de bajo costo',
    'Community health centers, rural clinics, health departments': 'Centros de salud comunitarios, clínicas rurales, departamentos de salud',

    // The 44 patient specialties
    'Primary care / family doctor': 'Atención primaria / médico de familia',
    'Skin / dermatology': 'Piel / dermatología',
    'Eye care': 'Cuidado de los ojos',
    'Pediatrics (children)': 'Pediatría (niños)',
    'Heart / cardiology': 'Corazón / cardiología',
    'Orthopedics & sports injury': 'Ortopedia y lesiones deportivas',
    'Women\'s health / OB-GYN': 'Salud de la mujer / ginecología y obstetricia',
    'Mental health & counseling': 'Salud mental y consejería',
    'Chiropractic': 'Quiropráctica',
    'Physical & occupational therapy': 'Terapia física y ocupacional',
    'Allergy & immunology': 'Alergia e inmunología',
    'Lung, breathing & sleep': 'Pulmones, respiración y sueño',
    'Digestive / gastroenterology': 'Digestivo / gastroenterología',
    'Kidney / nephrology': 'Riñón / nefrología',
    'Diabetes & hormones': 'Diabetes y hormonas',
    'Cancer care / oncology': 'Cáncer / oncología',
    'Arthritis / rheumatology': 'Artritis / reumatología',
    'Brain & nerves / neurology': 'Cerebro y nervios / neurología',
    'Ear, nose & throat': 'Oído, nariz y garganta',
    'Urology': 'Urología',
    'Foot & ankle / podiatry': 'Pie y tobillo / podiatría',
    'Pain management': 'Manejo del dolor',
    'Plastic & reconstructive surgery': 'Cirugía plástica y reconstructiva',
    'Speech & language therapy': 'Terapia del habla y del lenguaje',
    'Nutrition & dietitian': 'Nutrición y dietista',
    'Acupuncture, massage & naturopathy': 'Acupuntura, masajes y naturopatía',
    'Urgent care & emergency': 'Urgencias y emergencias',
    'Imaging & lab': 'Imágenes y laboratorio',
    'Pharmacy': 'Farmacia',
    'Home health & in-home care': 'Salud y cuidado en el hogar',
    'Nursing & assisted living': 'Hogares de ancianos y vida asistida',
    'Hearing & audiology': 'Audición y audiología',
    'Behavior therapy (ABA)': 'Terapia conductual (ABA)',
    'Nursing (RN, LPN)': 'Enfermería (RN, LPN)',
    'Physician assistant': 'Asistente médico',
    'Care coordination & community health': 'Coordinación de cuidados y salud comunitaria',
    'Hospital-based clinicians': 'Profesionales de hospital',
    'General surgery': 'Cirugía general',
    'Infectious disease': 'Enfermedades infecciosas',
    'Genetics & genetic counseling': 'Genética y asesoría genética',
    'Hospice & palliative care': 'Hospicio y cuidados paliativos',
    'Other health services': 'Otros servicios de salud',

    // Results
    'Places (clinics, pharmacies)': 'Lugares (clínicas, farmacias)',
    'Clinicians': 'Profesionales',
    'Map': 'Mapa',
    'List': 'Lista',
    'Sort results': 'Ordenar resultados',
    'Best match': 'Mejor coincidencia',
    'Nearest first': 'Más cercanos primero',
    'Verified first': 'Verificados primero',
    'Most procedures': 'Más procedimientos',
    'Accepting new patients': 'Acepta pacientes nuevos',
    'Not taking new patients': 'No acepta pacientes nuevos',
    'Not taking patients': 'No acepta pacientes',
    'Takes my insurance': 'Acepta mi seguro',
    'Telehealth': 'Telesalud',
    '✓ Verified by ProviderPulse': '✓ Verificado por ProviderPulse',
    'Verified by ProviderPulse': 'Verificado por ProviderPulse',
    '✓ Verified': '✓ Verificado',
    'Insurance not confirmed': 'Seguro no confirmado',
    'Ask them to call you': 'Pedir que le llamen',
    'Request appointment': 'Solicitar cita',
    'Call': 'Llamar',
    'Details': 'Detalles',
    'Directions': 'Cómo llegar',
    'Show on map': 'Ver en el mapa',

    // Enhanced listings (enhanced-listing.js)
    'Enhanced listing': 'Ficha ampliada',
    'Hours today': 'Horario de hoy',
    'Hours:': 'Horario:',
    'Closed all day': 'Cerrado todo el día',
    'Insurance taken': 'Seguros que acepta',
    'Book online': 'Reservar en línea',
    'Opens the practice\'s own booking page': 'Abre la página de reservas de la propia consulta',
    'Office hours': 'Horario de atención',
    'Today': 'Hoy',
    'Monday': 'Lunes', 'Tuesday': 'Martes', 'Wednesday': 'Miércoles', 'Thursday': 'Jueves',
    'Friday': 'Viernes', 'Saturday': 'Sábado', 'Sunday': 'Domingo',
    'Location': 'Ubicación',
    'Locations': 'Ubicaciones',
    'Address added by the practice': 'Dirección agregada por la consulta',
    'The practice gave us this list. Call to confirm your plan.': 'La consulta nos dio esta lista. Llame para confirmar su plan.',
    'No matches with these filters': 'No hay resultados con estos filtros',
    'Try turning some filters off.': 'Pruebe a quitar algunos filtros.',
    'Try a wider distance or a nearby ZIP.': 'Pruebe una distancia mayor o un código postal cercano.',
    'Filters like "Accepting new patients" only apply to practices verified on ProviderPulse. Try turning some off.': 'Filtros como "Acepta pacientes nuevos" solo se aplican a consultas verificadas en ProviderPulse. Pruebe a quitar algunos.',
    'This area has more listings than we can show at once, so these are a sample. Try a shorter distance.': 'Esta zona tiene más listados de los que podemos mostrar a la vez, así que estos son una muestra. Pruebe una distancia menor.',
    'Part of the directory did not answer in time, so this list is missing some providers.': 'Parte del directorio no respondió a tiempo, así que faltan algunos proveedores en esta lista.',
    'The registry does not say which hospitals have an emergency room, so call ahead if you can.': 'El registro no indica qué hospitales tienen sala de emergencias, así que llame antes si puede.',
    'Provider': 'Proveedor',
    'Providers': 'Proveedores',

    // Detail sheet
    'The practice claimed this listing and we checked its NPI against the federal NPPES registry. Insurance, new patients and telehealth come from the practice.': 'La consulta reclamó este listado y verificamos su NPI en el registro federal NPPES. El seguro, los pacientes nuevos y la telesalud los informa la consulta.',
    'Not claimed by the practice. Name, address and phone come from NPPES, which practices update themselves, so call to confirm.': 'La consulta no ha reclamado este listado. El nombre, la dirección y el teléfono provienen de NPPES, que las consultas actualizan por su cuenta, así que llame para confirmar.',
    'From the federal registry': 'Del registro federal',
    'Specialty': 'Especialidad',
    'Address': 'Dirección',
    'Phone': 'Teléfono',
    'Accepts': 'Acepta',
    'From Medicare records': 'De los registros de Medicare',
    'Not in Medicare\'s monthly file of clinicians. That\'s common for newer practices and providers who don\'t bill Medicare.': 'No aparece en el archivo mensual de profesionales clínicos de Medicare. Es común en consultas nuevas y en proveedores que no facturan a Medicare.',
    'Also at this address': 'También en esta dirección',
    'No other listings at this address.': 'No hay otros listados en esta dirección.',
    'Report a wrong listing': 'Reportar un listado incorrecto',
    'Something else is wrong': 'Hay otro error',
    'Wrong phone': 'Teléfono incorrecto',
    'Wrong specialty': 'Especialidad incorrecta',
    'Moved': 'Se mudó',
    'Closed': 'Cerró',
    'Other': 'Otro',

    // Call me back
    'Call the practice': 'Llamar a la consulta',
    'Online callback requests are not available right now. Please call the practice.': 'Por ahora no se puede pedir en línea que le llamen. Llame a la consulta.',
    'That practice is no longer in your results, or does not take callback requests here. Search again, or call them.': 'Esa consulta ya no está en sus resultados o no recibe aquí solicitudes de llamada. Busque de nuevo o llámela.',
    'The practice gets your name and number and calls you to set up a visit. Don\'t include health details; they\'ll ask what you need when they call.': 'La consulta recibe su nombre y número y le llama para programar una visita. No incluya detalles de salud; le preguntarán qué necesita cuando llamen.',
    'Your name': 'Su nombre',
    'Phone number': 'Número de teléfono',
    'Your phone number': 'Su número de teléfono',
    'Best time to call': 'Mejor hora para llamar',
    'Any time': 'Cualquier hora',
    'Morning': 'Mañana',
    'Afternoon': 'Tarde',
    'Early evening': 'Al anochecer',
    'Send my number': 'Enviar mi número',
    'We share your name and number only with this practice and delete the request after 90 days. No account needed.': 'Compartimos su nombre y número solo con esta consulta y borramos la solicitud después de 90 días. No necesita una cuenta.',

    // Appointments (signed in)
    'Waiting for the practice': 'Esperando a la consulta',
    'Confirmed': 'Confirmada',
    'Completed': 'Completada',
    'Cancelled': 'Cancelada',
    'Declined by the practice': 'Rechazada por la consulta',
    'Any time that suits the practice': 'Cuando le convenga a la consulta',
    'Anything else to note': 'Algo más que deba saber',

    // Conditions (account and navigator chips)
    'Diabetes': 'Diabetes',
    'High blood pressure': 'Presión arterial alta',
    'Heart disease': 'Enfermedad del corazón',
    'Asthma / COPD': 'Asma / EPOC',
    'Arthritis': 'Artritis',
    'Back or joint pain': 'Dolor de espalda o de articulaciones',
    'Mental health': 'Salud mental',
    'Kidney disease': 'Enfermedad renal',
    'Cancer care': 'Atención del cáncer',
    'Pregnancy / prenatal': 'Embarazo / prenatal',
    'Pediatric care': 'Atención pediátrica',
    'Preventive care / checkup': 'Atención preventiva / chequeo',
    'Sleep disorders': 'Trastornos del sueño',
    'Weight management': 'Control de peso',
    'First name': 'Nombre',
    'Last name': 'Apellido',
    'Insurance plan': 'Plan de seguro',
    'Health concerns (optional)': 'Problemas de salud (opcional)',
    'Plans in your area': 'Planes en su zona',
    'National carriers': 'Aseguradoras nacionales',
    'Your health information is encrypted, visible only to you, and never sold or shared without your consent.': 'Su información de salud está cifrada, solo usted puede verla y nunca se vende ni se comparte sin su consentimiento.',

    // From Medicare records (detail sheet)
    'Checking Medicare\'s monthly file…': 'Consultando el archivo mensual de Medicare…',
    'We could not load Medicare\'s file just now.': 'No pudimos cargar el archivo de Medicare en este momento.',
    'Look up school and practice': 'Buscar facultad y consulta',
    'Asking Medicare\'s live service. This can take up to 25 seconds…': 'Consultando el servicio en línea de Medicare. Puede tardar hasta 25 segundos…',
    'Medicare\'s live service didn\'t answer in time.': 'El servicio en línea de Medicare no respondió a tiempo.',
    'Medicare\'s live service is not accepting our requests right now.': 'El servicio en línea de Medicare no acepta nuestras consultas en este momento.',
    'Medicare\'s live service is not working right now.': 'El servicio en línea de Medicare no funciona en este momento.',
    'Medicare\'s live service has no more about this clinician.': 'El servicio en línea de Medicare no tiene más datos de este profesional.',
    'Low-cost clinics': 'Clínicas de bajo costo',
    'Dialysis centers': 'Centros de diálisis', 'dialysis centers first': 'primero los centros de diálisis',
    'diabetes': 'la diabetes', 'heart health': 'la salud del corazón', 'recovery': 'la recuperación', 'mental health': 'la salud mental', 'pregnancy': 'el embarazo',
    'cancer care': 'el cáncer', 'back pain': 'el dolor de espalda', 'joint pain': 'el dolor de articulaciones', 'breathing': 'la respiración', 'memory care': 'la memoria',
    'kidney care': 'los riñones', 'autism': 'el autismo', 'stroke recovery': 'la recuperación de un derrame cerebral', 'weight': 'el peso', 'arthritis': 'la artritis',
    'Medicare specialty': 'Especialidad en Medicare',
    'Enrolled in Medicare': 'Inscrito en Medicare',
    'Offers telehealth to Medicare patients': 'Ofrece telesalud a pacientes de Medicare',
    'File released': 'Archivo publicado',

    // Data as of panel and the language switch itself
    'Data as of': 'Datos al',
    'Español': 'Español',
    'Names, addresses and registry specialties stay in English, as the government publishes them.': 'Los nombres, las direcciones y las especialidades del registro aparecen en inglés, como los publica el gobierno.'
  };

  // Text with numbers or names in it. Each entry: [pattern, function of the
  // match returning Spanish]. `tr` translates a fragment that is itself in ES.
  function tr(x) { return Object.prototype.hasOwnProperty.call(ES, x) ? ES[x] : x; }
  var DIAS = { Mon: 'lun', Tue: 'mar', Wed: 'mié', Thu: 'jue', Fri: 'vie', Sat: 'sáb', Sun: 'dom' };
  var PATTERNS = [
    [/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)(?:–(Mon|Tue|Wed|Thu|Fri|Sat|Sun))? (\d{1,2}:\d{2} [AP]M) to (\d{1,2}:\d{2} [AP]M)$/,
      function (m) { return DIAS[m[1]] + (m[2] ? '–' + DIAS[m[2]] : '') + ' ' + m[3] + ' a ' + m[4]; }],
    [/^(\d{1,2}:\d{2} [AP]M) to (\d{1,2}:\d{2} [AP]M)$/, function (m) { return m[1] + ' a ' + m[2]; }],
    [/^(\d+) more locations?$/, function (m) { return m[1] + (m[1] === '1' ? ' ubicación más' : ' ubicaciones más'); }],
    [/^and (\d+) more$/, function (m) { return 'y ' + m[1] + ' más'; }],
    [/^Call (\(\d{3}\) \d{3}-\d{4}|[+\d][\d ().-]{6,})$/, function (m) { return 'Llamar al ' + m[1]; }],
    [/^Within (\d+) mi$/, function (m) { return 'Hasta ' + m[1] + ' mi'; }],
    [/^Within (\d+) miles$/, function (m) { return 'Hasta ' + m[1] + ' millas'; }],
    [/^Step (\d) of 4$/, function (m) { return 'Paso ' + m[1] + ' de 4'; }],
    [/^Also for (.+):$/, function (m) { return ES[m[1]] ? 'También para ' + ES[m[1]] + ':' : null; }],
    [/^(No practice in these results has told us its plans|We could not load which plans practices take)\. Call to confirm they (?:take (.+)|see patients without insurance)\.$/,
      function (m) { return (m[1][0] === 'N' ? 'Ninguna consulta en estos resultados nos ha dicho sus planes' : 'No pudimos cargar qué planes aceptan las consultas') + '. Llame para confirmar que ' + (m[2] ? 'aceptan ' + m[2] : 'atienden a pacientes sin seguro') + '.'; }],
    [/^within (\d+) mi of (.+)$/, function (m) { return 'a menos de ' + m[1] + ' mi de ' + m[2]; }],
    [/^(.+) \(([\d,]+)\)$/, function (m) { return ES[m[1]] ? ES[m[1]] + ' (' + m[2] + ')' : null; }],
    [/^All (\d+) specialties →$/, function (m) { return 'Las ' + m[1] + ' especialidades →'; }],
    [/^\+ (\d+) more at this address$/, function (m) { return '+ ' + m[1] + ' más en esta dirección'; }],
    [/^(\d+) other listings? at this address\. They may be separate practices; the registry does not record who works where\.$/,
      function (m) { return m[1] + (m[1] === '1' ? ' otro listado' : ' otros listados') + ' en esta dirección. Pueden ser consultas distintas; el registro no indica quién trabaja dónde.'; }],
    [/^([\d.<\s]+) mi from (\S+), about (\d+) min drive \(ZIP to ZIP estimate\)$/,
      function (m) { return m[1] + ' mi de ' + m[2] + ', unos ' + m[3] + ' min en auto (estimado entre códigos postales)'; }],
    [/^([\d.<\s]+) mi from (.+?)( \(straight line\))?$/, function (m) { return m[1] + ' mi de ' + m[2] + (m[3] ? ' (en línea recta)' : ''); }],
    [/^Search within (\d+) miles$/, function (m) { return 'Buscar a menos de ' + m[1] + ' millas'; }],
    [/^No (.+) within (\d+) miles$/, function (m) { return ES[m[1]] ? 'No hay ' + ES[m[1]].toLowerCase() + ' a menos de ' + m[2] + ' millas' : null; }],
    [/^Show (\d+) more of ([\d,]+)$/, function (m) { return 'Mostrar ' + m[1] + ' más de ' + m[2]; }],
    [/^Takes your (.+)$/, function (m) { return 'Acepta su ' + m[1]; }],
    [/^Takes ([^.]{1,80})$/, function (m) { return 'Acepta ' + m[1]; }],
    [/^(.+) not listed, call to confirm$/, function (m) { return m[1] + ' no aparece, llame para confirmar'; }],
    [/^([\d,]+) (.+)$/, function (m) { return ES[m[2]] ? m[1] + ' ' + ES[m[2]] : null; }],
    [/^(?:"(Takes .+|Sees patients without insurance)" covers|Showing) only practices that told us their plans \(([\d,]+ of [\d,]+) here\)\. Most listings have not, so a practice without the badge may still (?:take (.+)|see patients without insurance)\. Call to confirm\.$/,
      function (m) { return (m[1] ? '"' + translate(m[1]) + '" solo incluye' : 'Solo se muestran las') + ' consultas que nos dijeron sus planes (' + m[2].replace(' of ', ' de ') + ' aquí). La mayoría no lo ha hecho, así que una consulta sin la etiqueta puede ' + (m[3] ? 'aceptar ' + m[3] : 'atender a pacientes sin seguro') + '. Llame para confirmar.'; }]
  ];

  function translate(text) {
    if (text == null) return text;
    var lead = text.match(/^\s*/)[0], tail = text.match(/\s*$/)[0], core = text.trim();
    if (!core) return text;
    var out = tr(core);
    if (out === core) {
      // "Label · 38017 · 10 mi": translate each part on its own.
      if (core.indexOf(' · ') > 0) out = core.split(' · ').map(function (p) { return translate(p); }).join(' · ');
      else for (var i = 0; i < PATTERNS.length; i++) {
        var m = core.match(PATTERNS[i][0]);
        if (m) { var r = PATTERNS[i][1](m); if (r) { out = r; break; } }
      }
    }
    return out === core ? text : lead + out + tail;
  }

  var ATTRS = ['placeholder', 'aria-label', 'title'];
  function translateTree(node) {
    if (node.nodeType === 3) {
      var p = node.parentNode;
      if (p && /^(SCRIPT|STYLE|TEXTAREA)$/.test(p.nodeName)) return;
      var v = translate(node.nodeValue);
      if (v !== node.nodeValue) node.nodeValue = v;
      return;
    }
    if (node.nodeType !== 1 || /^(SCRIPT|STYLE|TEXTAREA)$/.test(node.nodeName)) return;
    if (node.hasAttribute && node.hasAttribute('data-no-i18n')) return;
    ATTRS.forEach(function (a) {
      var v = node.getAttribute(a);
      if (v) { var t = translate(v); if (t !== v) node.setAttribute(a, t); }
    });
    for (var c = node.firstChild; c; c = c.nextSibling) translateTree(c);
  }

  function lang() {
    try { return localStorage.getItem('pp.lang') === 'es' ? 'es' : 'en'; } catch (e) { return 'en'; }
  }
  function setLang(l) {
    try { localStorage.setItem('pp.lang', l === 'es' ? 'es' : 'en'); } catch (e) { /* private mode: this visit only */ }
    if (l === 'es') { try { if (window.Track) window.Track.step('app', 'lang_spanish'); } catch (e) { /* counting never breaks the page */ } }
    location.reload();
  }

  function start() {
    var hdr = document.getElementById('hdr');
    if (hdr && !document.getElementById('langBtn')) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'pill lang'; b.id = 'langBtn'; b.setAttribute('data-no-i18n', '');
      b.setAttribute('lang', lang() === 'es' ? 'en' : 'es');
      b.textContent = lang() === 'es' ? 'English' : 'Español';
      b.addEventListener('click', function () { setLang(lang() === 'es' ? 'en' : 'es'); });
      var spacer = hdr.querySelector('.spacer');
      hdr.insertBefore(b, spacer ? spacer.nextSibling : hdr.firstChild);
    }
    if (lang() !== 'es') return;
    document.documentElement.lang = 'es';
    var note = document.createElement('div');
    note.className = 'lang-beta'; note.setAttribute('role', 'note');
    note.textContent = ES['Names, addresses and registry specialties stay in English, as the government publishes them.'];
    var main = document.getElementById('main');
    if (main && main.parentNode) main.parentNode.insertBefore(note, main);
    translateTree(document.body);
    if (document.title === 'ProviderPulse · Find care near you') document.title = 'ProviderPulse · Encuentre atención médica cerca de usted';
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'characterData') translateTree(m.target);
        else if (m.type === 'attributes') translateTree(m.target);
        else m.addedNodes.forEach(translateTree);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  var api = { ES: ES, PATTERNS: PATTERNS, translate: translate, lang: lang };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.PPI18n = api;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
})(typeof window !== 'undefined' ? window : this);
