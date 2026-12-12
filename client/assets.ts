/** Public assets must follow Vite's base path, including GitHub project Pages. */
export const asset=(path:string)=>import.meta.env.BASE_URL+path.replace(/^\/+/, '');
