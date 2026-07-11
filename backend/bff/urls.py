from django.urls import path

from . import views

app_name = "bff"

urlpatterns = [
    path("farms/", views.farms_list, name="farms_list"),
    path("farms/<slug:slug>/layout/", views.farm_layout, name="farm_layout"),
    path(
        "farms/<slug:slug>/layout-options/",
        views.farm_layout_options,
        name="farm_layout_options",
    ),
    path("farms/<slug:slug>/live/", views.farm_live, name="farm_live"),
]
