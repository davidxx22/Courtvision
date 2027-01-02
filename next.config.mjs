import { withWorkflow } from 'workflow/next';

export default withWorkflow({
  poweredByHeader:false,
  async headers(){
    return [{source:'/sw.js',headers:[{key:'Cache-Control',value:'no-cache, no-store, must-revalidate'},{key:'Service-Worker-Allowed',value:'/'}]}];
  }
});
