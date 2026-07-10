from django.urls import path

from . import views

app_name = "bff"

urlpatterns = [
    path("farms/", views.farms_list, name="farms_list"),
    path("farms/<slug:slug>/layout/", views.farm_layout, name="farm_layout"),
]
