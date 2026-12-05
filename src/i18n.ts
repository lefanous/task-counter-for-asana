import streamDeck from "@elgato/streamdeck";

export const LANGS = ["da", "en", "zh", "hi", "es", "fr"] as const;
export type Lang = (typeof LANGS)[number];

type Strings = {
	today: string;
	overdue: (n: number) => string;
	newTasks: (n: number) => string;
	enterToken: string;
	pickColumn: string;
	invalidToken: string;
	rateLimit: string;
	offline: string;
	error: string;
	allClear: string;
	overdueShort: string;
	tomorrow: string;
	quickAdd: string;
	noSection: string;
	noProject: string;
	dialogTitle: string;
	dialogMessage: string;
	dialogOk: string;
	dialogCancel: string;
};

const STRINGS: Record<Lang, Strings> = {
	da: {
		allClear: "Alt klaret",
		overdueShort: "Forfalden",
		tomorrow: "I morgen",
		noProject: "Ingen (My Tasks)",
		quickAdd: "Ny opgave",
		noSection: "(ingen kolonne)",
		dialogTitle: "Ny Asana-opgave",
		dialogMessage: "Opgavens titel (fx »Ring Peter i morgen @mads«):",
		dialogOk: "Opret",
		dialogCancel: "Annuller",
		today: "I dag",
		overdue: (n) => `${n} forfaldne`,
		newTasks: (n) => `+${n} nye`,
		enterToken: "Log ind",
		pickColumn: "Vælg kolonne",
		invalidToken: "Token ugyldig",
		rateLimit: "Rate limit",
		offline: "Offline",
		error: "Fejl",
	},
	en: {
		allClear: "All clear",
		overdueShort: "Overdue",
		tomorrow: "Tomorrow",
		noProject: "None (My Tasks)",
		quickAdd: "New task",
		noSection: "(no column)",
		dialogTitle: "New Asana task",
		dialogMessage: "Task title (e.g. “Call Peter tomorrow @mads”):",
		dialogOk: "Create",
		dialogCancel: "Cancel",
		today: "Today",
		overdue: (n) => `${n} overdue`,
		newTasks: (n) => `+${n} new`,
		enterToken: "Sign in",
		pickColumn: "Pick column",
		invalidToken: "Invalid token",
		rateLimit: "Rate limit",
		offline: "Offline",
		error: "Error",
	},
	zh: {
		allClear: "全部完成",
		overdueShort: "已逾期",
		tomorrow: "明天",
		noProject: "无（我的任务）",
		quickAdd: "新任务",
		noSection: "（无分栏）",
		dialogTitle: "新建 Asana 任务",
		dialogMessage: "任务标题（例如“明天给 Peter 打电话 @mads”）：",
		dialogOk: "创建",
		dialogCancel: "取消",
		today: "今天",
		overdue: (n) => `${n} 项逾期`,
		newTasks: (n) => `+${n} 项新任务`,
		enterToken: "请登录",
		pickColumn: "选择分栏",
		invalidToken: "令牌无效",
		rateLimit: "请求过多",
		offline: "离线",
		error: "错误",
	},
	hi: {
		allClear: "सब पूरा",
		overdueShort: "विलंबित",
		tomorrow: "कल",
		noProject: "कोई नहीं (My Tasks)",
		quickAdd: "नया कार्य",
		noSection: "(कोई कॉलम नहीं)",
		dialogTitle: "नया Asana कार्य",
		dialogMessage: "कार्य का शीर्षक (जैसे “कल पीटर को फोन करें @mads”):",
		dialogOk: "बनाएँ",
		dialogCancel: "रद्द करें",
		today: "आज",
		overdue: (n) => `${n} विलंबित`,
		newTasks: (n) => `+${n} नए`,
		enterToken: "साइन इन करें",
		pickColumn: "कॉलम चुनें",
		invalidToken: "अमान्य टोकन",
		rateLimit: "रेट लिमिट",
		offline: "ऑफ़लाइन",
		error: "त्रुटि",
	},
	es: {
		allClear: "Todo listo",
		overdueShort: "Vencida",
		tomorrow: "Mañana",
		noProject: "Ninguno (Mis tareas)",
		quickAdd: "Nueva tarea",
		noSection: "(sin columna)",
		dialogTitle: "Nueva tarea de Asana",
		dialogMessage: "Título de la tarea (p. ej. «Llamar a Peter mañana @mads»):",
		dialogOk: "Crear",
		dialogCancel: "Cancelar",
		today: "Hoy",
		overdue: (n) => `${n} vencidas`,
		newTasks: (n) => `+${n} nuevas`,
		enterToken: "Inicia sesión",
		pickColumn: "Elige columna",
		invalidToken: "Token inválido",
		rateLimit: "Límite API",
		offline: "Sin conexión",
		error: "Error",
	},
	fr: {
		allClear: "Tout est fait",
		overdueShort: "En retard",
		tomorrow: "Demain",
		noProject: "Aucun (Mes tâches)",
		quickAdd: "Nouvelle tâche",
		noSection: "(aucune colonne)",
		dialogTitle: "Nouvelle tâche Asana",
		dialogMessage: "Titre de la tâche (ex. « Appeler Peter demain @mads ») :",
		dialogOk: "Créer",
		dialogCancel: "Annuler",
		today: "Aujourd'hui",
		overdue: (n) => `${n} en retard`,
		newTasks: (n) => `+${n} nouvelles`,
		enterToken: "Connexion",
		pickColumn: "Choisir colonne",
		invalidToken: "Jeton invalide",
		rateLimit: "Limite API",
		offline: "Hors ligne",
		error: "Erreur",
	},
};

/** Resolve a language setting ("auto" / undefined → Stream Deck app language, else English). */
export function resolveLang(setting: string | undefined): Lang {
	if (setting && (LANGS as readonly string[]).includes(setting)) return setting as Lang;
	const app = (streamDeck.info.application.language ?? "en").slice(0, 2);
	return (LANGS as readonly string[]).includes(app) ? (app as Lang) : "en";
}

export function strings(setting: string | undefined): Strings {
	return STRINGS[resolveLang(setting)];
}
