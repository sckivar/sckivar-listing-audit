// Server-only adapter. Never expose the API key or call sequence endpoints.
export function apolloAdapter(key, fetcher=fetch) {
 const request=async(path,body)=>{const response=await fetcher('https://api.apollo.io/api/v1/'+path,{method:'POST',headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Api-Key':key},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Apollo request failed');return response.json()};
 return {
  async searchContacts(email){const out=await request('contacts/search',{q_keywords:email,per_page:100,page:1});const contacts=Array.isArray(out.contacts)?out.contacts:[];return {contacts,complete:out.pagination?.total_pages===1 || out.pagination?.total_entries===0};},
  async createTask({contactId,ownerId,title,note}){const out=await request('tasks',{contact_id:contactId,user_id:ownerId,type:'action_item',status:'scheduled',priority:'high',due_at:new Date().toISOString(),title,note});if(!out.task?.id)throw Error('Task not confirmed');return out.task.id;}
 };
}
