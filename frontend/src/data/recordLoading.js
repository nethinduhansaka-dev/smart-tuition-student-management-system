import { createContext, useContext } from "react";

export const RecordLoading = createContext(false);
export const useRecordLoading = () => useContext(RecordLoading);
