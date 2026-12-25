from fastapi import FastAPI,Path, HTTPException ,Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, computed_field
from typing import Annotated, Literal, Optional
import json

class Patient(BaseModel):
    id: Annotated[str, Field(...,description= 'ID of Patient',examples=['P001'])]
    name: Annotated[str, Field(...,description= 'Name of patient',examples = ['Aditya'])]
    city: Annotated[str, Field(...,description= 'City of Patient (Current City)')]
    age: Annotated[int, Field(...,gt = 0 , lt = 120,description = 'Age of Patient')]
    gender: Annotated[Literal['male','female','others'],Field(...,description= 'Pateint Gender')]
    height: Annotated[float,Field(...,gt = 0,description= 'Height of Patient in mtrs')]
    weight: Annotated[float,Field(...,gt = 0,description= 'Weight of Patient in Kgs')]


    @computed_field
    @property
    def bmi(self) -> float:
        return self.weight/(self.height**2)

    @computed_field
    @property
    def verdict(self) -> str:

        if self.bmi < 18.5:
            return 'Underweight'
        elif self.bmi < 25:
            return 'Normal'
        elif self.bmi < 30:
            return 'Normal'
        else:
            return 'Obese'

class PatientUpdate(BaseModel):
    name: Annotated[Optional[str], Field(description= 'Name of patient',defualt = None,examples = ['Aditya'])]
    city: Annotated[Optional[str], Field(description= 'City of Patient (Current City)',defualt = None)]
    age: Annotated[Optional[int], Field(gt = 0 , lt = 120,description = 'Age of Patient',defualt = None)]
    gender: Annotated[Optional[Literal['male','female','others']],Field(description= 'Pateint Gender',defualt = None)]
    height: Annotated[Optional[float],Field(gt = 0,description= 'Height of Patient in mtrs',defualt = None)]
    weight: Annotated[Optional[float],Field(gt = 0,description= 'Weight of Patient in Kgs',defualt = None)]


app = FastAPI() #! Creating obj

def load_patients():
    with open('patients.json','r') as f:
        data = json.load(f)

    return data

def save_file(data):
    with open('patients.json','w') as f:
        json.dump(data,f)


@app.get("/about")
def about():
    return {'Messege': 'Patient Management System'}



@app.get("/view")
def view():
    data = load_patients()

    return data

@app.get("/patient/{patient_id}")
def view_patient(patient_id: str = Path(..., description = "Patient's Id",examples = ["P001"])):
    data = load_patients()

    if patient_id in data:
        return data[patient_id]
    raise HTTPException(status_code = 404,detail = 'Patient Not Found')

@app.get("/sort")
def sort(sort_by: str = Query(...,description = "Sort on Basis of Height , Weight or BMI"),order: str = Query('asc',description = 'Sort Data in asc or desc order')):

    sort_field = ['height','weight','bmi']
    order_field = ['asc','desc']

    if sort_by not in sort_field:
        raise HTTPException(status_code = 400,detail = f'Invalid Field seleted , select from {sort_field}')
    if order not in order_field:
        raise HTTPException(status_code = 400,detail = f"Invalid Field Selected, Select from {order_field}")

    data = load_patients()

    order_data = True if(order == 'desc') else False

    sorted_data = sorted(data.values(),key = lambda x: x.get(sort_by,0),reverse= order_data)

    return sorted_data

@app.post('/create')
def create_patient(patient: Patient):

    #! S1 --> Load Existing Data

    data = load_patients()

    #! S2 --> Check is that patient is Already exist or not and if present then raise error

    if patient.id in data:
        raise HTTPException(status_code = 409,detail = 'Patient Already Present')

    #! S3 --> Create New Patient but this is in dict
    data[patient.id] = patient.model_dump(exclude = ['id'])

    #! S4 --> Save as json format
    save_file(data)

    return JSONResponse(status_code = 201,content = {'messege': 'Patient Created Succsesfully'})

@app.put('/edit/{patient_id}')
def edit_profile(patient_id: str,patient_update: PatientUpdate):
    data = load_patients()

    if patient_id not in data:
        raise HTTPException(status_code = 404,detail = 'Patient Not Found')

    existing_patient_info = data[patient_id]

    updated_patient_info = patient_update.model_dump(exclude_unset = True)

    for key,value in updated_patient_info.items():
        existing_patient_info[key] = value

    data[patient_id] = existing_patient_info

    #! To modify bmi as well as verdict we again made Patient pydantic obj

    existing_patient_info['id'] = patient_id
    patient_obj = Patient(**existing_patient_info)

    existing_patient_info = patient_obj.model_dump(exclude = 'id')

    #! Adding this dict to data 
    data[patient_id] = existing_patient_info

    #? Saving Data
    save_file(data)

    return JSONResponse(status_code = 200,content = {'Messege': 'Patient Updated'})


@app.delete("/delete/{patient_id}")

def delete_patient(patient_id:str):

    #! Data Load

    data = load_patients()

    if patient_id not in data:
        raise HTTPException(status_code = 404,detail = 'Patient Not Found')

    del data[patient_id]

    save_file(data)

    return JSONResponse(status_code = 200,content = {'Messege': 'Patient Deleted'})











