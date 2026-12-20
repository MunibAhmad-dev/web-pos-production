import { toast } from 'sonner';

// The desktop's notices: a title with a line under it.
const addNotification = (title, message, type = 'info') => (toast[type] || toast.info)(title, { description: message || undefined });
const value = { addNotification };
export const useNotifications = () => value;
