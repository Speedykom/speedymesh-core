import React, { createContext, useContext, useState, ReactNode } from 'react';

interface MenuVisibilityContextType {
  isMenuVisible: boolean;
  setMenuVisible: (visible: boolean) => void;
}

const MenuVisibilityContext = createContext<
  MenuVisibilityContextType | undefined
>(undefined);

export const MenuVisibilityProvider: React.FC<{
  children: ReactNode;
}> = ({ children }) => {
  const [isMenuVisible, setMenuVisible] = useState<boolean>(true);

  return (
    <MenuVisibilityContext.Provider value={{ isMenuVisible, setMenuVisible }}>
      {children}
    </MenuVisibilityContext.Provider>
  );
};

export const useMenuVisibility = (): MenuVisibilityContextType => {
  const context = useContext(MenuVisibilityContext);
  if (context === undefined) {
    throw new Error(
      'useMenuVisibility must be used within a MenuVisibilityProvider'
    );
  }
  return context;
};
