import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({plugins:[vue()],server:{fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/var/**','**/server/**']}},build:{target:['es2020','safari14','chrome87']}})
