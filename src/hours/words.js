// Words for the pages volunteers and record checkers see, in English and
// Spanish. The coordinator's screens are in English for now.
import { getLocale } from '../i18n/index.jsx';

const LANG_KEY = 'woi_hours_lang';
export const startLang = () => {
    try { const v = localStorage.getItem(LANG_KEY); if (v === 'en' || v === 'es') return v; } catch { /* private mode */ }
    return getLocale().startsWith('es') ? 'es' : 'en';
};
export const keepLang = (v) => { try { localStorage.setItem(LANG_KEY, v); } catch { /* private mode */ } };

export const WORDS = {
    en: {
        other: 'Español',
        // errors
        too_many: 'Too many tries. Wait an hour, or ask the coordinator.',
        no_door: 'This sign-in link no longer works. Ask the coordinator for the new one.',
        paused: 'This group is paused. Ask the coordinator what to do.',
        no_card: 'No card has this code. Check for typos, or ask the coordinator for a new card.',
        need_activity: 'Pick what you will do today.',
        forgot: 'It looks like you forgot to sign out last time. Ask the coordinator to fill in that time, then sign in again.',
        not_checked: 'We are still checking this group. You can make a record as soon as that is done.',
        no_hours: 'No confirmed hours in this month yet.',
        no_record: 'No record has this code. Check for typos.',
        broke: 'That did not go through. Check the connection and try again.',
        // door
        door_eyebrow: 'Volunteer sign-in',
        door_have: 'I have a card',
        door_new: 'First time here',
        door_card: 'Your card code',
        door_go: 'Sign in or out',
        door_name: 'First and last name',
        door_name_hint: 'Use the name on your ID if you may need to show this record to someone.',
        door_make: 'Get my card',
        door_next: 'Next: sign in',
        door_what: 'What will you do today?',
        door_what_other: 'Something else',
        door_start: 'Start my time',
        door_in: 'You are signed in, {name}.',
        door_in_more: 'Come back to this page and use your card to sign out when you leave.',
        door_out: 'You are signed out, {name}. Today: {time}.',
        door_out_more: 'A coordinator confirms your time next.',
        door_done: 'Done',
        card_is: 'Your card code, {name}',
        card_keep: 'Take a photo or write it down. You need it to sign in and out, and to see your hours. Anyone with this code can see your hours, so keep it private.',
        card_open: 'This is my own phone: keep my card here',
        card_kept: 'Kept on this phone.',
        // my hours
        my_title: 'My volunteer hours',
        my_sub: 'See your hours and make a record for a month. No account needed.',
        my_add: 'Add a card',
        my_show: 'Show my hours',
        my_month: 'Month',
        my_total: 'Confirmed this month',
        my_total_more: 'across {n} groups',
        my_wait: '{time} waiting for a coordinator to confirm',
        my_80: 'The Medicaid rule uses 80 hours a month. Paid work, school and job training can count toward the same 80, so you may not need them all here.',
        my_none: 'No hours in this month.',
        my_make: 'Make my record',
        my_remove: 'Take this card off this phone',
        my_forget: 'Erase my name and hours',
        my_forget_ask: 'This erases your name, hours and records at {group} for good. Records you already gave someone will stop checking out. Erase them?',
        my_forget_yes: 'Yes, erase everything',
        my_cancel: 'Keep them',
        my_forgot: 'Erased.',
        st_open: 'Signed in now', st_waiting: 'Waiting', st_confirmed: 'Confirmed', st_void: 'Removed',
        // record
        rec_title: 'Record of volunteer hours',
        rec_name: 'Volunteer', rec_month: 'Month', rec_total: 'Confirmed hours', rec_group: 'Organization',
        rec_contact: 'Person who can confirm', rec_date: 'Date', rec_what: 'What they did', rec_time: 'Time', rec_by: 'Confirmed by',
        rec_code: 'Check this record at {link} with code {code}',
        rec_made: 'Made {date}',
        kind_nonprofit: 'Nonprofit', kind_faith: 'Faith group', kind_school: 'School', kind_public: 'Public agency',
        rec_note: 'The organization confirmed these hours. World of Ideas keeps the record. The state or office that asked for it decides whether it is accepted.',
        rec_print: 'Print or save as PDF', rec_copy: 'Copy the check link', rec_copied: 'Copied',
        // check
        chk_title: 'Check a volunteer record',
        chk_sub: 'For caseworkers, schools, courts and employers. No account needed.',
        chk_label: '12-character code from the record', chk_go: 'Check',
        chk_real: 'This record is real.',
        chk_reduced: 'The organization has removed some of these hours since this record was made. Ask the volunteer for a new record.',
        chk_paused: 'This organization is paused on World of Ideas. Call its contact person before you rely on this record.',
    },
    es: {
        other: 'English',
        too_many: 'Demasiados intentos. Espere una hora o pregunte a la persona encargada.',
        no_door: 'Este enlace ya no funciona. Pida el nuevo a la persona encargada.',
        paused: 'Este grupo está en pausa. Pregunte a la persona encargada qué hacer.',
        no_card: 'Ninguna tarjeta tiene este código. Revise si hay errores o pida una tarjeta nueva.',
        need_activity: 'Elija lo que hará hoy.',
        forgot: 'Parece que la última vez no registró su salida. Pida a la persona encargada que anote ese tiempo y vuelva a registrar su entrada.',
        not_checked: 'Todavía estamos revisando este grupo. Podrá hacer un registro cuando terminemos.',
        no_hours: 'Todavía no hay horas confirmadas en este mes.',
        no_record: 'Ningún registro tiene este código. Revise si hay errores.',
        broke: 'No se pudo enviar. Revise la conexión e intente otra vez.',
        door_eyebrow: 'Registro de voluntarios',
        door_have: 'Tengo una tarjeta',
        door_new: 'Es mi primera vez',
        door_card: 'El código de su tarjeta',
        door_go: 'Registrar entrada o salida',
        door_name: 'Nombre y apellido',
        door_name_hint: 'Use el nombre de su identificación si quizás tenga que mostrar este registro.',
        door_make: 'Obtener mi tarjeta',
        door_next: 'Siguiente: registrar mi entrada',
        door_what: '¿Qué hará hoy?',
        door_what_other: 'Otra cosa',
        door_start: 'Empezar mi tiempo',
        door_in: 'Su entrada está registrada, {name}.',
        door_in_more: 'Cuando se vaya, vuelva a esta página y use su tarjeta para registrar la salida.',
        door_out: 'Su salida está registrada, {name}. Hoy: {time}.',
        door_out_more: 'Ahora una persona encargada confirma su tiempo.',
        door_done: 'Listo',
        card_is: 'El código de su tarjeta, {name}',
        card_keep: 'Tome una foto o anótelo. Lo necesita para registrar su entrada y salida y para ver sus horas. Cualquier persona con este código puede ver sus horas, así que no lo comparta.',
        card_open: 'Este es mi teléfono: guardar mi tarjeta aquí',
        card_kept: 'Guardada en este teléfono.',
        my_title: 'Mis horas de voluntariado',
        my_sub: 'Vea sus horas y haga un registro del mes. No necesita una cuenta.',
        my_add: 'Agregar una tarjeta',
        my_show: 'Ver mis horas',
        my_month: 'Mes',
        my_total: 'Confirmadas este mes',
        my_total_more: 'en {n} grupos',
        my_wait: '{time} por confirmar',
        my_80: 'La regla de Medicaid usa 80 horas al mes. El trabajo pagado, los estudios y la capacitación laboral pueden contar para las mismas 80 horas, así que quizás no las necesite todas aquí.',
        my_none: 'No hay horas en este mes.',
        my_make: 'Hacer mi registro',
        my_remove: 'Quitar esta tarjeta de este teléfono',
        my_forget: 'Borrar mi nombre y mis horas',
        my_forget_ask: 'Esto borra para siempre su nombre, sus horas y sus registros en {group}. Los registros que ya entregó dejarán de ser válidos al revisarlos. ¿Borrarlos?',
        my_forget_yes: 'Sí, borrar todo',
        my_cancel: 'Conservarlos',
        my_forgot: 'Borrado.',
        st_open: 'Entrada registrada', st_waiting: 'Por confirmar', st_confirmed: 'Confirmada', st_void: 'Quitada',
        rec_title: 'Registro de horas de voluntariado',
        rec_name: 'Voluntario/a', rec_month: 'Mes', rec_total: 'Horas confirmadas', rec_group: 'Organización',
        rec_contact: 'Persona que puede confirmar', rec_date: 'Fecha', rec_what: 'Actividad', rec_time: 'Tiempo', rec_by: 'Confirmado por',
        rec_code: 'Revise este registro en {link} con el código {code}',
        rec_made: 'Hecho el {date}',
        kind_nonprofit: 'Organización sin fines de lucro', kind_faith: 'Grupo religioso', kind_school: 'Escuela', kind_public: 'Agencia pública',
        rec_note: 'La organización confirmó estas horas. World of Ideas guarda el registro. El estado o la oficina que lo pidió decide si lo acepta.',
        rec_print: 'Imprimir o guardar como PDF', rec_copy: 'Copiar el enlace para revisarlo', rec_copied: 'Copiado',
        chk_title: 'Revisar un registro de voluntariado',
        chk_sub: 'Para trabajadores sociales, escuelas, tribunales y empleadores. No necesita una cuenta.',
        chk_label: 'Código de 12 caracteres del registro', chk_go: 'Revisar',
        chk_real: 'Este registro es real.',
        chk_reduced: 'La organización quitó algunas de estas horas después de hacer este registro. Pida un registro nuevo.',
        chk_paused: 'Esta organización está en pausa en World of Ideas. Llame a su contacto antes de confiar en este registro.',
    },
};

export const say = (lang) => (key, vars = {}) => {
    const text = WORDS[lang]?.[key] ?? WORDS.en[key] ?? key;
    return text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
};

const LOCALE = { en: 'en-US', es: 'es-US' };
const parts = (d) => String(d).slice(0, 10).split('-').map(Number);
export const showDay = (d, lang = 'en') => { const [y, m, n] = parts(d); return new Date(y, m - 1, n).toLocaleDateString(LOCALE[lang], { month: 'short', day: 'numeric', year: 'numeric' }); };
export const showMonth = (d, lang = 'en') => { const [y, m] = parts(d); return new Date(y, m - 1, 1).toLocaleDateString(LOCALE[lang], { month: 'long', year: 'numeric' }); };
export const showStamp = (ts, lang = 'en') => new Date(ts).toLocaleDateString(LOCALE[lang], { month: 'short', day: 'numeric', year: 'numeric' });
export const showTime = (minutes) => {
    const n = Math.max(0, Number(minutes) || 0);
    const h = Math.floor(n / 60);
    const m = n % 60;
    return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
};
export const monthOf = (d) => `${String(d).slice(0, 7)}-01`;
export const shiftMonth = (month, by) => {
    const [y, m] = parts(month);
    const d = new Date(Date.UTC(y, m - 1 + by, 1));
    return d.toISOString().slice(0, 10);
};
