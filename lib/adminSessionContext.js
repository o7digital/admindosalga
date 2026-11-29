import { createContext, useContext } from 'react';

export const AdminSessionContext = createContext({
  request: (...args) => globalThis.fetch(...args), expired: false,
});

export const useAdminSession = () => useContext(AdminSessionContext);
