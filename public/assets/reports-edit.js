(function(){
  'use strict';
  var reportData=null,loading=false,loadedKey='',original=window.bindReportActions;
  function esc(value){return window.escapeHtml(String(value==null?'':value))}
  function semester(){return window.activeSemester||'Ganjil'}
  function key(value){return window.academicSubjectKey?window.academicSubjectKey(value):String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'')}
  function apiReport(){
    var classId=window.activeClassId||0,term=semester(),context=String((window.currentUser||{}).id)+':'+classId+':'+term;
    if(loading||loadedKey===context)return;
    loading=true;
    authRequest('api/laporan?kelas_id='+encodeURIComponent(classId)+'&semester='+encodeURIComponent(term),{cache:'no-store'}).then(function(result){
      if(context!==String((window.currentUser||{}).id)+':'+(window.activeClassId||0)+':'+semester())return;reportData=result.data||{};loadedKey=context;enhance();
    }).catch(function(error){toast(error.message||'Data laporan gagal dimuat.')}).finally(function(){loading=false;if(window.page==='reports'&&context!==String((window.currentUser||{}).id)+':'+(window.activeClassId||0)+':'+semester())apiReport()});
  }
  function findSubject(name){var rows=reportData&&reportData.mata_pelajaran||[],wanted=[name],defs=window.reportSubjects||[];var def=defs.find(function(item){return key(item[0])===key(name)||key(item[1])===key(name)});if(def)wanted.push(def[0],def[1]);var ids=wanted.map(key);return rows.find(function(row){return ids.indexOf(key(row.nama_mata_pelajaran))>=0})}
  function addHeader(table){
    var first=table&&table.tHead&&table.tHead.rows[0];if(!first||first.querySelector('[data-report-action-head]'))return;
    var cell=document.createElement('th');cell.rowSpan=table.tHead.rows.length;cell.textContent='Aksi';cell.dataset.reportActionHead='1';first.appendChild(cell);
  }
  function enhance(){
    if(window.currentRole!=='walas'||window.page!=='reports'||!reportData)return;
    var daya=document.querySelector('#reportDaya .report-table'),walas=document.querySelector('#reportWalas .report-table');
    if(daya){
      addHeader(daya);
      Array.prototype.forEach.call(daya.tBodies[0].rows,function(row){
        if(row.cells.length<9)return;
        var subject=findSubject(row.cells[1].textContent.trim());if(!subject)return;
        if(subject.laporan_kurikulum_id){row.cells[6].textContent=subject.elemen_rencana||'';row.cells[7].textContent=subject.elemen_terlaksana||'';row.cells[8].textContent=subject.target_kurikulum||'';}
        var actionCell=row.querySelector('.report-edit-action');
        if(!actionCell){actionCell=row.insertCell(-1);actionCell.className='report-edit-action'}
        var dataButton=actionCell.querySelector('[data-report-curriculum-edit]');if(!dataButton){dataButton=document.createElement('button');dataButton.type='button';dataButton.className='panel-action';dataButton.dataset.reportCurriculumEdit='1';dataButton.textContent='Edit data';actionCell.appendChild(dataButton)}
        dataButton.dataset.subjectId=subject.id;dataButton.dataset.subjectName=subject.nama_mata_pelajaran;
        var gradeButton=actionCell.querySelector('[data-report-subject-grade-edit]');if(!gradeButton){gradeButton=document.createElement('button');gradeButton.type='button';gradeButton.className='panel-action';gradeButton.dataset.reportSubjectGradeEdit='1';gradeButton.textContent='Edit nilai';actionCell.appendChild(gradeButton)}
        gradeButton.dataset.subjectId=subject.id;gradeButton.dataset.subjectName=subject.nama_mata_pelajaran;
      });
    }
    if(walas){
      addHeader(walas);
      Array.prototype.forEach.call(walas.tBodies[0].rows,function(row){
        if(row.cells.length<9)return;
        var student=(window.students||[]).find(function(item){return String(item[0]).trim()===row.cells[1].textContent.trim()}),subject=findSubject(row.cells[2].textContent.trim());if(!student||!subject)return;
        var action=row.querySelector('[data-report-grade-edit]');
        if(!action){var td=row.insertCell(-1);td.className='report-edit-action';action=document.createElement('button');action.type='button';action.className='panel-action';action.dataset.reportGradeEdit='1';action.textContent='Edit nilai';td.appendChild(action)}
        action.dataset.studentNis=String(student[1]).trim().replace(/[.]0$/,'');action.dataset.studentName=student[0];action.dataset.subjectId=subject.id;action.dataset.subjectName=subject.nama_mata_pelajaran;
      });
    }
  }
  function openCurriculum(button){
    var subject=findSubject(button.dataset.subjectName);if(!subject)return;
    var row=button.closest('tr'),fields=[['elemen_rencana','Elemen/TP Rencana',row.cells[6].textContent],['elemen_terlaksana','Elemen/TP Terlaksana',row.cells[7].textContent],['target_kurikulum','Target Kurikulum',row.cells[8].textContent]];
    var html='<form>'+fields.map(function(field){return '<label>'+field[1]+'<textarea id="report-'+field[0]+'" maxlength="5000" rows="2">'+esc(field[2])+'</textarea></label>'}).join('')+'<p class="stat-note">Data disimpan untuk kelas dan semester yang sedang dipilih.</p><div class="modal-actions"><button type="button" class="filter-btn" id="cancelModal">Batal</button><button type="button" class="primary-btn" id="saveReportCurriculum">Simpan</button></div></form>';
    modal('Edit Data Daya Serap',esc(subject.nama_mata_pelajaran),html);
    document.getElementById('saveReportCurriculum').onclick=function(){
      var save=this;save.disabled=true;
      authRequest('api/laporan/kurikulum',{method:'PUT',body:JSON.stringify({kelas_id:window.activeClassId,semester:semester(),mata_pelajaran_id:subject.id,elemen_rencana:document.getElementById('report-elemen_rencana').value,elemen_terlaksana:document.getElementById('report-elemen_terlaksana').value,target_kurikulum:document.getElementById('report-target_kurikulum').value})})
        .then(function(result){closeModal();reportData=null;loadedKey='';toast(result.message||'Data laporan tersimpan.');apiReport()})
        .catch(function(error){save.disabled=false;toast(error.message||'Data laporan gagal disimpan.')});
    };
  }
  function openGradeEditor(button){
    var classId=window.activeClassId,term=semester(),subjectId=Number(button.dataset.subjectId),fixedNis=button.dataset.studentNis||'',subjectName=button.dataset.subjectName,studentName=button.dataset.studentName||'';
    authRequest('api/akademik?kelas_id='+encodeURIComponent(classId)+'&semester='+encodeURIComponent(term),{cache:'no-store'}).then(function(data){
      var subject=(data.subjects||[]).find(function(row){return Number(row.id)===subjectId});if(!subject)throw new Error('Mata pelajaran tidak dapat diakses.');
      var components=window.academicComponentKeys(),valuesByNis={},studentsByNis={};(window.students||[]).forEach(function(student){studentsByNis[String(student[1]).trim().replace(/[.]0$/,'')]=student[0]});
      (data.data||[]).filter(function(row){return Number(row.mata_pelajaran_id)===subjectId}).forEach(function(row){var rowNis=String(row.nis).trim().replace(/[.]0$/,'');if(!valuesByNis[rowNis])valuesByNis[rowNis]={};valuesByNis[rowNis][window.academicComponentKey(row.nama_komponen)]=Number(row.nilai)});
      var activeNis=fixedNis||String((window.students||[])[0]&&window.students[0][1]||'').trim().replace(/[.]0$/,'');
      function componentInputs(){var values=valuesByNis[activeNis]||{};return components.map(function(component){var value=values[component];return '<label>'+esc(window.academicComponentLabel(component))+'<input type="number" min="0" max="100" step="0.01" data-grade-component="'+esc(component)+'" value="'+(value===undefined?'':esc(value))+'"></label>'}).join('')}
      var chooser=fixedNis?'':'<label>Pilih Siswa<select id="reportGradeStudent">'+(window.students||[]).map(function(student){var id=String(student[1]).trim().replace(/[.]0$/,'');return '<option value="'+esc(id)+'"'+(id===activeNis?' selected':'')+'>'+esc(student[0])+' · '+esc(student[1])+'</option>'}).join('')+'</select></label>';
      var html='<form>'+chooser+'<p class="stat-note">Ubah nilai komponen untuk '+(fixedNis?esc(studentName)+' · ':'siswa terpilih · ')+esc(subjectName)+'. Kosongkan komponen yang ingin dihapus.</p><div class="report-grade-edit-grid">'+componentInputs()+'</div><p id="reportGradeEditError" class="login-error"></p><div class="modal-actions"><button type="button" class="filter-btn" id="cancelModal">Batal</button><button type="button" class="primary-btn" id="saveReportGrade">Simpan Nilai</button></div></form>';
      modal('Edit Nilai Siswa',esc(studentName||'Pilih Siswa')+' · '+esc(subjectName)+' · '+esc(term),html);
      var chooserElement=document.getElementById('reportGradeStudent');if(chooserElement)chooserElement.onchange=function(){activeNis=this.value;document.querySelector('.report-grade-edit-grid').innerHTML=componentInputs()};
      document.getElementById('saveReportGrade').onclick=function(){
        var save=this,inputs=Array.prototype.slice.call(document.querySelectorAll('[data-grade-component]')),values=valuesByNis[activeNis]||{},changed=inputs.filter(function(input){var before=values[input.dataset.gradeComponent],after=input.value.trim()===''?null:Number(input.value);return after!==(before===undefined?null:before)});
        if(inputs.some(function(input){return input.value.trim()!==''&&(!isFinite(Number(input.value))||Number(input.value)<0||Number(input.value)>100)})){document.getElementById('reportGradeEditError').textContent='Nilai harus berada di antara 0 dan 100.';return}
        if(!changed.length){closeModal();return}
        save.disabled=true;var chain=Promise.resolve();
        changed.forEach(function(input){chain=chain.then(function(){var value=input.value.trim()===''?null:Number(input.value);return authRequest('api/akademik',{method:'POST',body:JSON.stringify({kelas_id:classId,semester:term,mata_pelajaran_id:subjectId,komponen:input.dataset.gradeComponent,values:(function(){var row={};row[activeNis]=value;return row})()})})})});
        chain.then(function(){closeModal();toast('Nilai berhasil diperbarui.');if(window.AIWalasPages&&window.AIWalasPages.reports)window.AIWalasPages.reports();else window.render()}).catch(function(error){save.disabled=false;document.getElementById('reportGradeEditError').textContent=error.message||'Nilai gagal disimpan.'});
      };
    }).catch(function(error){toast(error.message||'Nilai gagal dimuat.')});
  }
  document.addEventListener('click',function(event){
    var curriculum=event.target.closest&&event.target.closest('[data-report-curriculum-edit]');if(curriculum){openCurriculum(curriculum);return}
    var grade=event.target.closest&&event.target.closest('[data-report-grade-edit]');if(grade)openGradeEditor(grade);
    var subjectGrade=event.target.closest&&event.target.closest('[data-report-subject-grade-edit]');if(subjectGrade)openGradeEditor(subjectGrade);
  });
  document.addEventListener('click',function(event){if(event.target.closest&&event.target.closest('[data-report-tab]'))setTimeout(enhance,0)});
  window.bindReportActions=function(){if(typeof original==='function')original.apply(this,arguments);setTimeout(apiReport,0);setTimeout(enhance,30)};
  if(window.MutationObserver){var root=document.getElementById('pageContent');if(root)new MutationObserver(function(){if(window.page==='reports'){setTimeout(apiReport,0);setTimeout(enhance,30)}}).observe(root,{childList:true,subtree:true})}
  window.addEventListener('aiwalas:class-changed',function(){reportData=null;loadedKey=''});
})();
