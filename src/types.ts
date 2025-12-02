export interface Reminder {
  text: string;
  sendAt?: string;
}

export interface UserConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  telegramBotToken?: string;
  telegramChatId?: string;
  completedSetup?: boolean;
}

export interface User {
  email: string;
  userId?: string;
  config?: UserConfig;
  items?: string[];
}
