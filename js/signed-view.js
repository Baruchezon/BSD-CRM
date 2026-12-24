(function(root){
  'use strict';
  async function open(table,id,button){
    if(button?.disabled)return;
    // Reserve the viewer inside the tap, before the permission check, for mobile browsers.
    const tab=root.open('about:blank','_blank');
    if(tab)tab.opener=null;
    if(button)button.disabled=true;
    try{
      const {data,error}=await root.supabaseClient.rpc('verified_signed_drive_file',{p_table:table,p_id:id});
      if(error)throw error;
      if(typeof data!=='string'||!/^[A-Za-z0-9_-]{10,200}$/.test(data)){
        tab?.close();
        root.alert('לא נמצא עותק חתום מאומת בדרייב עבור ההסכם הזה. יש לבדוק את הקישור או את הרשאת הצפייה.');
        return;
      }
      const url='https://drive.google.com/file/d/'+data+'/view';
      if(tab)tab.location.replace(url);
      else {
        const link=document.createElement('a');
        link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.className='btn';
        link.textContent='פתיחת ההסכם החתום בדרייב';
        button?.after(link);
      }
    }catch(_){
      tab?.close();root.alert('לא ניתן לבדוק את ההסכם כעת. אפשר לנסות שוב.');
    }finally{if(button)button.disabled=false;}
  }
  root.BSDSignedView={open};
})(window);
