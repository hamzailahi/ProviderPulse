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

    // Homepage (home.html, 2026-12-27)
    'Find the right care near you': 'Encuentre la atención adecuada cerca de usted',
    'Search doctors, clinics and pharmacies anywhere in the country. It\'s free, and you don\'t need an account.': 'Busque médicos, clínicas y farmacias en todo el país. Es gratis y no necesita una cuenta.',
    'Primary care in Collierville, TN': 'Atención primaria en Collierville, TN',
    'Real listings, December 2026. Map: USGS.': 'Listados reales, diciembre de 2026. Mapa: USGS.',
    'Or start with a kind of care': 'O empiece por un tipo de atención',
    'Know before you call': 'Infórmese antes de llamar',
    'Is it close?': '¿Está cerca?',
    'Results show the distance, the address and the place on a map.': 'Los resultados muestran la distancia, la dirección y el lugar en un mapa.',
    'Do they take my insurance?': '¿Aceptan mi seguro?',
    'Practices that claimed their listing can say which plans they take.': 'Los consultorios que reclamaron su listado pueden indicar qué planes aceptan.',
    'Can I get in?': '¿Me pueden atender?',
    'They can also say if they\'re accepting new patients, and some take bookings online.': 'También pueden indicar si aceptan pacientes nuevos, y algunos permiten reservar en línea.',
    'Family doctor, 0.4 miles away': 'Médico de familia, a 0.4 millas',
    'Verified': 'Verificado',
    'Languages': 'Idiomas',
    'English and Spanish': 'Inglés y español',
    'An invented practice, to show what a claimed listing can hold.': 'Un consultorio inventado, para mostrar lo que puede incluir un listado reclamado.',

    // Start screen and search
    'Let\'s fix the search': 'Corrijamos la búsqueda',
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
    'Tell us what you need, such as a dentist, back pain or an MRI.': 'Díganos qué necesita, por ejemplo, un dentista, dolor de espalda o una resonancia magnética.',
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
    'Exact address not shown': 'No se muestra la dirección exacta',
    'This is my home address': 'Esta es la dirección de mi casa',
    'We will stop showing the street, map pin, phone and fax for this listing. The name, specialty, city and ZIP stay. We don\'t ask who you are, and we check every request.': 'Dejaremos de mostrar la calle, el punto en el mapa, el teléfono y el fax de este listado. El nombre, la especialidad, la ciudad y el código postal se quedan. No le preguntamos quién es, y revisamos cada solicitud.',
    'Hide it now': 'Ocultarla ahora',
    '✓ Done. The address and phone are no longer shown.': '✓ Listo. La dirección y el teléfono ya no se muestran.',
    '✓ Thanks. This looks like a workplace, so we will check it before changing the listing.': '✓ Gracias. Parece un lugar de trabajo, así que lo revisaremos antes de cambiar el listado.',
    'You have sent several requests. Please try again in an hour.': 'Ha enviado varias solicitudes. Intente de nuevo en una hora.',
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
    'Low-cost clinics': 'Clínicas de bajo costo',
    // Procedures (procedure-finder.js)
    'Colonoscopy': 'Colonoscopia',
    'Upper endoscopy (EGD)': 'Endoscopia superior (EGD)',
    'Cataract surgery': 'Cirugía de cataratas',
    'Knee replacement': 'Reemplazo de rodilla',
    'Hip replacement': 'Reemplazo de cadera',
    'Knee arthroscopy': 'Artroscopia de rodilla',
    'Mammogram': 'Mamografía',
    'Bone density scan': 'Densitometría ósea',
    'Echocardiogram': 'Ecocardiograma',
    'Heart stress test': 'Prueba de esfuerzo cardíaco',
    'Heart catheterization and stents': 'Cateterismo cardíaco y stents',
    'Carotid ultrasound': 'Ultrasonido de carótida',
    'Sleep study': 'Estudio del sueño',
    'Allergy testing': 'Pruebas de alergia',
    'Skin biopsy': 'Biopsia de piel',
    'Mohs surgery': 'Cirugía de Mohs',
    'Hearing test': 'Prueba de audición',
    'Joint injection': 'Inyección en la articulación',
    'Spine injection': 'Inyección en la columna',
    'Carpal tunnel surgery': 'Cirugía del túnel carpiano',
    'Cystoscopy': 'Cistoscopia',
    'Prostate biopsy': 'Biopsia de próstata',
    'Medicare annual wellness visit': 'Visita anual de bienestar de Medicare',
    'Eye exam': 'Examen de la vista',
    'Eye injections (macular degeneration)': 'Inyecciones en el ojo (degeneración macular)',
    'Botox for migraine': 'Bótox para la migraña',
    'Earwax removal': 'Extracción de cerumen',
    'Nasal endoscopy': 'Endoscopia nasal',
    'This procedure': 'Este procedimiento',
    'Medicare\'s procedure records did not load. Please try again, or try a smaller distance.': 'No se cargaron los registros de procedimientos de Medicare. Intente de nuevo o con una distancia menor.',
    'From Medicare\'s 2024 claims: how often each clinician or center billed traditional Medicare for this, most first. Medicare covers mostly people 65 and over, and CMS leaves out anyone with fewer than 11 Medicare patients for a code, so a busy practice with younger or privately insured patients can be missing.': 'Según las reclamaciones de Medicare de 2024: cuántas veces cada profesional o centro facturó esto a Medicare tradicional, de más a menos. Medicare cubre sobre todo a personas de 65 años o más, y CMS omite a quien tuvo menos de 11 pacientes de Medicare para un código, así que puede faltar una consulta con mucha actividad y pacientes más jóvenes o con seguro privado.',
    // Treatment and test sites (specialties.js): the name, and the count line
    'Dialysis centers': 'Centros de diálisis',
    'Sleep labs': 'Laboratorios del sueño',
    'Infusion centers': 'Centros de infusión',
    'Cardiac rehab centers': 'Centros de rehabilitación cardíaca',
    'Endoscopy centers': 'Centros de endoscopia',
    'Lithotripsy centers': 'Centros de litotricia',
    'Residential treatment centers': 'Centros de tratamiento residencial',
    'Medical day care for children': 'Guarderías médicas para niños',
    'Mammography centers': 'Centros de mamografía',
    'Eyewear stores': 'Ópticas',
    'Dental hygienists': 'Higienistas dentales',
    'Dental assistants': 'Asistentes dentales',
    'Dental lab technicians': 'Técnicos de laboratorio dental',
    'Dental therapists': 'Terapeutas dentales',
    'Denturists': 'Denturistas',
    'Opticians': 'Ópticos',
    'Eye technicians and assistants': 'Técnicos y asistentes de la vista',
    'Contact lens fitters': 'Adaptadores de lentes de contacto',
    'Ocularists': 'Ocularistas',
    'Orthoptists': 'Ortoptistas',
    'Hearing aid specialists': 'Especialistas en audífonos',
    'Audiology assistants': 'Asistentes de audiología',
    'Hearing technologists': 'Técnicos en audición',
    'Podiatric assistants': 'Asistentes de podiatría',
    'Dietetic technicians': 'Técnicos en dietética',
    'Dietary managers': 'Gerentes de dietética',
    'Physical therapy assistants': 'Asistentes de fisioterapia',
    'Occupational therapy assistants': 'Asistentes de terapia ocupacional',
    'Athletic trainers': 'Entrenadores atléticos',
    'Recreation therapists': 'Terapeutas recreativos',
    'Speech therapy assistants': 'Asistentes de terapia del habla',
    'Speech technologists': 'Técnicos del habla',
    'Behavior technicians': 'Técnicos en conducta',
    'Assistant behavior analysts': 'Analistas de conducta asistentes',
    'Drama therapists': 'Dramaterapeutas',
    'Poetry therapists': 'Terapeutas de poesía',
    'Hearing aid stores': 'Tiendas de audífonos',
    'Day programs for people with developmental disabilities': 'Programas diurnos para personas con discapacidades del desarrollo',
    'Early intervention services': 'Servicios de intervención temprana',
    'A school district billing Medicaid, not a place to visit': 'Un distrito escolar que factura a Medicaid, no un lugar para visitar',
    'PACE: all-inclusive care for older adults': 'PACE: atención integral para adultos mayores',
    'Scheduled procedures only; not urgent care': 'Solo procedimientos programados; no es atención de urgencia',
    'Birth center': 'Centro de maternidad',
    'Workplace clinic': 'Clínica del lugar de trabajo',
    'Emergency care clinic (can be a freestanding ER)': 'Clínica de emergencias (puede ser una sala de emergencias independiente)',
    'Dialysis center': 'Centro de diálisis',
    'Endoscopy center': 'Centro de endoscopia',
    'Infusion center': 'Centro de infusión',
    'Opioid treatment program': 'Programa de tratamiento para opioides',
    'Transportable military unit': 'Unidad militar móvil',
    'Work injuries and employer exams': 'Lesiones de trabajo y exámenes para empleadores',
    'Prison health': 'Salud en prisiones',
    'Mobile imaging that visits facilities': 'Imágenes móviles que visitan centros',
    'Mobile mammography': 'Mamografía móvil',
    'Post-surgery recovery care': 'Recuperación después de una cirugía',
    'Cardiac rehab': 'Rehabilitación cardíaca',
    'Research site': 'Centro de investigación',
    'Sleep lab': 'Laboratorio del sueño',
    'Unit inside a hospital': 'Unidad dentro de un hospital',
    'Inpatient psychiatric unit': 'Unidad psiquiátrica con internación',
    'Inpatient rehab unit': 'Unidad de rehabilitación con internación',
    'Inpatient substance use unit': 'Unidad de adicciones con internación',
    'Long-stay hospital; may have no emergency room': 'Hospital de larga estancia; puede no tener sala de emergencias',
    'Children\'s hospital': 'Hospital infantil',
    'Critical access hospital': 'Hospital de acceso crítico',
    'Women\'s hospital': 'Hospital de la mujer',
    'Long-term acute care, by referral': 'Cuidados agudos prolongados, con remisión',
    'Psychiatric hospital': 'Hospital psiquiátrico',
    'Rehab hospital': 'Hospital de rehabilitación',
    'Children\'s rehab hospital': 'Hospital de rehabilitación infantil',
    'Specialty hospital; may have no emergency room': 'Hospital especializado; puede no tener sala de emergencias',
    'Makes dental appliances for dentists': 'Fabrica aparatos dentales para dentistas',
    'Insurance plan, not a care site': 'Plan de seguro, no un lugar de atención',
    'Memory care': 'Cuidado de la memoria',
    'Inpatient hospice': 'Hospicio con internación',
    'Residential care for intellectual disabilities': 'Atención residencial para discapacidades intelectuales',
    'Skilled nursing facility': 'Centro de enfermería especializada',
    'Lodging for patients': 'Alojamiento para pacientes',
    'Meals': 'Comidas',
    'Respite camp': 'Campamento de respiro',
    'Supplies nursing facilities': 'Abastece a centros de enfermería',
    'Medical alert systems': 'Sistemas de alerta médica',
    'Glasses and contacts': 'Anteojos y lentes de contacto',
    'Hearing aids': 'Audífonos',
    'Home-delivered meals': 'Comidas a domicilio',
    'Serves a hospital or institution, not the public': 'Atiende a un hospital o institución, no al público',
    'Serves nursing homes, not the public': 'Atiende a hogares de ancianos, no al público',
    'Mail order: no walk-in counter': 'Por correo: sin mostrador de atención',
    'An insurer\'s own pharmacy': 'Farmacia propia de una aseguradora',
    'Radioactive drugs for hospitals': 'Medicamentos radiactivos para hospitales',
    'Specialty drugs': 'Medicamentos especializados',
    'Portable imaging that visits facilities': 'Imágenes portátiles que visitan centros',
    'Prosthetics and braces': 'Prótesis y aparatos ortopédicos',
    'Ambulance. In an emergency, call 911': 'Ambulancia. En una emergencia, llame al 911',
    'Air ambulance. In an emergency, call 911': 'Ambulancia aérea. En una emergencia, llame al 911',
    'Water ambulance': 'Ambulancia acuática',
    'Rides to appointments (often covered by Medicaid)': 'Transporte a citas (a menudo lo cubre Medicaid)',
    'Arranges rides': 'Coordina transporte',
    'Ride-share company': 'Empresa de viajes compartidos',
    'Children under 3': 'Niños menores de 3 años',
    'Students of the school district': 'Estudiantes del distrito escolar',
    'Adults 55 and over who qualify': 'Adultos de 55 años o más que cumplan los requisitos',
    'Employees of the company': 'Empleados de la empresa',
    'Military': 'Militares',
    'Military and their families': 'Militares y sus familias',
    'People in custody': 'Personas detenidas',
    'Students of the school': 'Estudiantes de la escuela',
    'Veterans': 'Veteranos',
    'American Indian and Alaska Native people': 'Personas indígenas estadounidenses y nativas de Alaska',
    'Public health: free or low-cost services': 'Salud pública: servicios gratuitos o de bajo costo',
    'Charitable organization': 'Organización benéfica',
    'Community health center: often sliding-scale fees': 'Centro de salud comunitario: a menudo con tarifas según ingresos',
    'FQHC: sliding-scale fees by law, serves everyone': 'FQHC: tarifas según ingresos por ley, atiende a todos',
    'Migrant health center: sliding-scale fees': 'Centro de salud para migrantes: tarifas según ingresos',
    'Federal public health clinic': 'Clínica federal de salud pública',
    'Health department clinic: free or low-cost services': 'Clínica del departamento de salud: servicios gratuitos o de bajo costo',
    'Rural health clinic: serves underserved rural areas (sliding fees not required)': 'Clínica de salud rural: atiende zonas rurales con pocos servicios (no está obligada a ofrecer tarifas según ingresos)',
    'Low cost': 'Bajo costo',
    'Suggested for you': 'Sugerido para usted',
    'This listing did not load. Close this and press Search to try again.': 'Este perfil no se cargó. Ciérrelo y pulse Buscar para intentarlo de nuevo.',
    'Loading this listing…': 'Cargando este perfil…',
    'That provider is no longer in your results.': 'Ese proveedor ya no está en sus resultados.',
    'Not listed': 'No aparece',
    'Enrolled in Medicare, so they can order tests and make referrals for Medicare patients.': 'Está inscrito en Medicare, así que puede pedir pruebas y remitir a pacientes de Medicare.',
    'Looking for other listings here…': 'Buscando otros listados aquí…',
    'Other listings at this address could not be loaded.': 'No se pudieron cargar otros listados en esta dirección.',
    'Also practises at': 'También atiende en',
    'From Medicare enrollment. Call to confirm which office they see patients at.': 'Según la inscripción en Medicare. Llame para confirmar en qué consultorio atiende.',
    'What is wrong? We use reports to check listings; we don\'t ask who you are.': '¿Qué está mal? Usamos los reportes para revisar los listados; no le preguntamos quién es.',
    'Sending…': 'Enviando…',
    '✓ Thanks. We\'ll check this listing.': '✓ Gracias. Revisaremos este listado.',
    '✓ Thanks, we already have your report for this listing.': '✓ Gracias, ya tenemos su reporte sobre este listado.',
    'That didn\'t go through. Please try again later.': 'No se pudo enviar. Intente de nuevo más tarde.',
    'An Indian Health Service hospital. Its emergency room is open 24 hours and treats anyone; other care is for eligible American Indian and Alaska Native patients, and people found not eligible may be billed. The federal registry does not list it as a hospital, so we added it by hand. Call ahead to confirm services.': 'Un hospital del Servicio de Salud Indígena. Su sala de emergencias está abierta las 24 horas y atiende a cualquier persona; el resto de la atención es para pacientes indígenas estadounidenses y nativos de Alaska que cumplan los requisitos, y a quienes no los cumplan se les puede cobrar. El registro federal no lo incluye como hospital, así que lo agregamos a mano. Llame antes para confirmar los servicios.',
    'Practice': 'Consultorio',
    'Please enter your name.': 'Escriba su nombre.',
    'Please enter a 10-digit phone number.': 'Escriba un número de teléfono de 10 dígitos.',
    'That didn\'t go through. Please call the practice.': 'No se pudo enviar. Llame al consultorio.',
    'Request an appointment': 'Solicitar una cita',
    'That provider is no longer in your results, or does not take requests here yet. Search again, or call them.': 'Ese proveedor ya no está en sus resultados o todavía no recibe solicitudes aquí. Busque de nuevo o llámelo.',
    'Preferred date and time': 'Fecha y hora preferidas',
    'e.g. New patient, follow-up on blood pressure': 'p. ej., paciente nuevo, control de la presión',
    'Reason for visit': 'Motivo de la visita',
    'Send request': 'Enviar solicitud',
    'Reason for visit (optional)': 'Motivo de la visita (opcional)',
    'The practice sees your name, this time and your reason. Once they confirm, they can also see the health details on your profile to prepare for the visit.': 'El consultorio ve su nombre, esta hora y su motivo. Cuando confirme, también podrá ver los datos de salud de su perfil para preparar la visita.',
    'diabetes': 'la diabetes', 'heart health': 'la salud del corazón', 'recovery': 'la recuperación', 'mental health': 'la salud mental', 'pregnancy': 'el embarazo',
    'cancer care': 'el cáncer', 'back pain': 'el dolor de espalda', 'joint pain': 'el dolor de articulaciones', 'breathing': 'la respiración', 'memory care': 'la memoria',
    'sexual health': 'la salud sexual', 'wound care': 'el cuidado de heridas', 'kidney care': 'los riñones', 'autism': 'el autismo', 'stroke recovery': 'la recuperación de un derrame cerebral', 'weight': 'el peso', 'arthritis': 'la artritis',
    'Medicare specialty': 'Especialidad en Medicare',
    'Enrolled in Medicare': 'Inscrito en Medicare',
    'Offers telehealth to Medicare patients': 'Ofrece telesalud a pacientes de Medicare',
    'File released': 'Archivo publicado',
    'Medicare\'s rates': 'Tarifas de Medicare',
    'Accepts Medicare\'s approved amount': 'Acepta el monto aprobado por Medicare',
    'May charge more than Medicare\'s approved amount': 'Puede cobrar más que el monto aprobado por Medicare',

    'Show updated results': 'Ver los resultados actualizados',
    // Data dates panel and the language switch itself
    'Data dates': 'Fechas de los datos',
    'Español': 'Español',
    'Names, addresses and registry specialties stay in English, as the government publishes them.': 'Los nombres, las direcciones y las especialidades del registro aparecen en inglés, como los publica el gobierno.'
  };

  // Text with numbers or names in it. Each entry: [pattern, function of the
  // match returning Spanish]. `tr` translates a fragment that is itself in ES.
  function tr(x) { return Object.prototype.hasOwnProperty.call(ES, x) ? ES[x] : x; }
  var DIAS = { Mon: 'lun', Tue: 'mar', Wed: 'mié', Thu: 'jue', Fri: 'vie', Sat: 'sáb', Sun: 'dom' };
  var MESES = { January: 'enero', February: 'febrero', March: 'marzo', April: 'abril', May: 'mayo', June: 'junio', July: 'julio',
    August: 'agosto', September: 'septiembre', October: 'octubre', November: 'noviembre', December: 'diciembre' };
  var PATTERNS = [
    // A search that could not run, often one typed on the homepage (2026-12-28)
    [/^We couldn't find "(.+)" exactly\. Pick a match from the list under the box, check the address, or enter a 5-digit ZIP\.$/,
      function (m) { return 'No encontramos "' + m[1] + '" exactamente. Elija una opción de la lista debajo de la casilla, revise la dirección o escriba un código postal de 5 dígitos.'; }],
    [/^We couldn't find "(.+)"\. Check the address, or enter a 5-digit ZIP\.$/, function (m) { return 'No encontramos "' + m[1] + '". Revise la dirección o escriba un código postal de 5 dígitos.'; }],
    [/^We couldn't find ZIP (\d+)\. Check it and try again\.$/, function (m) { return 'No encontramos el código postal ' + m[1] + '. Revíselo e intente de nuevo.'; }],
    [/^"(.+)" is not a ZIP code\. Enter 5 digits, or a street address\.$/, function (m) { return '"' + m[1] + '" no es un código postal. Escriba 5 dígitos o una dirección.'; }],
    [/^We couldn't tell which kind of care "(.+)" means\. Pick a specialty below, or sign in to describe it to our helper\.$/,
      function (m) { return 'No pudimos saber qué tipo de atención significa "' + m[1] + '". Elija una especialidad abajo o inicie sesión para describirlo a nuestro asistente.'; }],
    [/^Confirmed by the practice on ([A-Z][a-z]+) (\d{1,2}), (\d{4})$/, function (m) { return MESES[m[1]] ? 'Confirmado por la consulta el ' + m[2] + ' de ' + MESES[m[1]] + ' de ' + m[3] : m[0]; }],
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
    [/^Show details ([\d,]+) practices? here added$/, function (m) { return m[1] === '1' ? 'Ver los datos que agregó 1 consulta de aquí' : 'Ver los datos que agregaron ' + m[1] + ' consultas de aquí'; }],
    [/^(No practice in these results has told us its plans|We could not load which plans practices take|Checking which of these practices told us their plans|Some practices here added details\. Show them to see any plans)\. Call to confirm they (?:take (.+)|see patients without insurance)\.$/,
      function (m) { return ({ N: 'Ninguna consulta en estos resultados nos ha dicho sus planes', W: 'No pudimos cargar qué planes aceptan las consultas', C: 'Estamos revisando cuáles de estas consultas nos dijeron sus planes', S: 'Algunas consultas de aquí agregaron datos. Muéstrelos para ver si indican planes' }[m[1][0]]) + '. Llame para confirmar que ' + (m[2] ? 'aceptan ' + m[2] : 'atienden a pacientes sin seguro') + '.'; }],
    // The listing page: Medicare lines, who a place is for, other listings
    [/^✓ Billed Medicare in (\d{4})(?: \(([\d,]+) services\))?\.$/, function (m) { return '✓ Facturó a Medicare en ' + m[1] + (m[2] ? ' (' + m[2] + ' servicios)' : '') + '.'; }],
    [/^Last billed Medicare in (\d{4})\. They may have retired, moved or stopped seeing Medicare patients, so call to check\.$/,
      function (m) { return 'La última vez que facturó a Medicare fue en ' + m[1] + '. Puede haberse jubilado, mudado o dejado de atender a pacientes de Medicare, así que llame para confirmar.'; }],
    [/^Billed Medicare ([\d,]+) times? in 2024(?: · at least ([\d,]+) patients)?$/, function (m) { return 'Facturó a Medicare ' + m[1] + (m[1] === '1' ? ' vez' : ' veces') + ' en 2024' + (m[2] ? ' · al menos ' + m[2] + ' pacientes' : ''); }],
    [/^at least ([\d,]+) patients$/, function (m) { return 'al menos ' + m[1] + ' pacientes'; }],
    [/^(At least )?([\d,]+) billed Medicare for (.+)$/, function (m) {
      var name = Object.keys(ES).filter(function (k) { return k.toLowerCase() === m[3]; })[0];
      return (m[1] ? 'Al menos ' : '') + m[2] + ' facturaron a Medicare: ' + (name ? ES[name].toLowerCase() : m[3]); }],
    [/^([\d,]+) hidden by filters$/, function (m) { return m[1] + (m[1] === '1' ? ' oculto' : ' ocultos') + ' por los filtros'; }],
    [/^See all (.+)$/, function (m) { return ES[m[1]] ? 'Ver todo: ' + ES[m[1]] : null; }],
    [/^(.+): billed Medicare ([\d,]+) times in 2024, at least ([\d,]+) patients \((.+)\)\.$/,
      function (m) { return tr(m[1]) + ': facturó a Medicare ' + m[2] + (m[2] === '1' ? ' vez' : ' veces') + ' en 2024, al menos ' + m[3] + ' pacientes (' + m[4] + ').'; }],
    [/^For: (.+)$/, function (m) { return 'Para: ' + tr(m[1]).replace(/^./, function (c) { return c.toLowerCase(); }); }],
    [/^At least (\d+ other listings? at this address\..+)$/, function (m) { return 'Al menos ' + translate(m[1]); }],
    [/^No other listings at this address\.$/, function () { return 'No hay otros listados en esta dirección.'; }],
    [/^and (\d+) more\.$/, function (m) { return 'y ' + m[1] + ' más.'; }],
    [/^A campus of (.+?)(, with an emergency room)?\. The federal registry lists only its parent hospital, so we added this site by hand\. Call ahead to confirm services\.$/,
      function (m) { return 'Una sede de ' + m[1] + (m[2] ? ', con sala de emergencias' : '') + '. El registro federal solo incluye el hospital principal, así que agregamos este lugar a mano. Llame antes para confirmar los servicios.'; }],
    [/^Registered under NPI (\d+), (.+), with a non-hospital code\.$/, function (m) { return 'Registrado con el NPI ' + m[1] + ', ' + m[2] + ', con un código que no es de hospital.'; }],
    [/^None of its own\. It bills under NPI (\d+), (.+)\.$/, function (m) { return 'No tiene uno propio. Factura con el NPI ' + m[1] + ', ' + m[2] + '.'; }],
    [/^Sent\. (.+) has your number and will call you\.$/, function (m) { return 'Enviado. ' + (m[1] === 'The practice' ? 'El consultorio' : m[1]) + ' tiene su número y le llamará.'; }],
    [/^Request sent\. (.+) will confirm or suggest another time\.$/, function (m) { return 'Solicitud enviada. ' + (m[1] === 'The practice' ? 'El consultorio' : m[1]) + ' confirmará o propondrá otra hora.'; }],
    [/^(at least )?([\d,]+|none listed) within (\d+) mi of (.+)$/, function (m) { return (m[1] ? 'al menos ' : '') + (m[2] === 'none listed' ? 'ninguno registrado' : m[2]) + ' a menos de ' + m[3] + ' mi de ' + m[4]; }],
    [/^(at least )?([\d,]+) related listings?$/, function (m) { return (m[1] ? 'al menos ' : '') + m[2] + (m[2] === '1' ? ' listado relacionado' : ' listados relacionados'); }],
    [/^within (\d+) mi of (.+)$/, function (m) { return 'a menos de ' + m[1] + ' mi de ' + m[2]; }],
    [/^(.+) \(([\d,]+)\)$/, function (m) { return ES[m[1]] ? ES[m[1]] + ' (' + m[2] + ')' : null; }],
    [/^All (\d+) specialties →$/, function (m) { return 'Las ' + m[1] + ' especialidades →'; }],
    [/^(\+|− Hide) (\d+) more at this address$/, function (m) { return (m[1] === '+' ? '+ ' : '− Ocultar ') + m[2] + ' más en esta dirección'; }],
    [/^(\d+) other listings? at this address\. They may be separate practices; the registry does not record who works where\.$/,
      function (m) { return m[1] + (m[1] === '1' ? ' otro listado' : ' otros listados') + ' en esta dirección. Pueden ser consultas distintas; el registro no indica quién trabaja dónde.'; }],
    [/^([\d.<\s]+) mi from (\S+), about (\d+) min drive \(ZIP to ZIP estimate\)$/,
      function (m) { return m[1] + ' mi de ' + m[2] + ', unos ' + m[3] + ' min en auto (estimado entre códigos postales)'; }],
    [/^([\d.<\s]+) mi from (.+?)( \(straight line\))?$/, function (m) { return m[1] + ' mi de ' + m[2] + (m[3] ? ' (en línea recta)' : ''); }],
    [/^Search within (\d+) miles$/, function (m) { return 'Buscar a menos de ' + m[1] + ' millas'; }],
    [/^Searching (.+) within (\d+) mi of (.+)…$/, function (m) { return ES[m[1]] ? 'Buscando ' + ES[m[1]].toLowerCase() + ' a menos de ' + m[2] + ' mi de ' + m[3] + '…' : null; }],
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
    // patient.js keeps the search for the reload, in this tab, used once.
    try { if (window.PPKeepSearch) window.PPKeepSearch(); } catch (e) { /* the page still changes language */ }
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
